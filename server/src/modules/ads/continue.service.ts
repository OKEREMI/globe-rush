import type pg from 'pg';
import { withTransaction } from '../../db/postgres.js';
import { AuthError } from '../auth/auth.errors.js';
import { configForUser } from '../config/config.service.js';
import { createAdView, localDay, lockUserAds } from './ads.service.js';
import { pickCampaign, startView } from '../sponsors/campaigns.js';

// Continue after Game Over (decision G24). Grants lives only; never points.

/** Countdown and network lead time allowed before the round clock starts. */
const START_LEAD_MS = 15000;

interface SeedForContinue {
  seed: string;
  user_id: string;
  offline: boolean;
  used_at: Date | null;
  issued_at: Date;
  expires_at: Date;
  lives: number | null;
  continue_lives: number | null;
  max_continues: number | null;
}

interface ContinueRow {
  ad_view_id: string | null;
  sponsor_view_id: string | null;
  sponsor_status: string | null;
  offered_at: Date;
  continued_at: Date | null;
  status: string | null;
  token: string | null;
  expires_at: Date | null;
}

async function lockSeed(client: pg.PoolClient, seed: string, userId: string): Promise<SeedForContinue> {
  const result = await client.query<SeedForContinue>(
    `SELECT seed, user_id, offline, used_at, issued_at, expires_at, lives, continue_lives, max_continues
     FROM round_seeds WHERE seed = $1 FOR UPDATE`,
    [seed],
  );
  const row = result.rows[0];
  if (!row || row.user_id !== userId) throw new AuthError('unknown_seed', 404);
  return row;
}

async function currentOffer(client: pg.PoolClient, seed: string): Promise<ContinueRow | null> {
  const result = await client.query<ContinueRow>(
    `SELECT c.ad_view_id, c.sponsor_view_id, s.status AS sponsor_status,
            c.offered_at, c.continued_at, v.status, v.token, v.expires_at
     FROM round_continues c
     LEFT JOIN ad_views v ON v.id = c.ad_view_id
     LEFT JOIN sponsor_video_views s ON s.id = c.sponsor_view_id
     WHERE c.seed = $1 FOR UPDATE OF c`,
    [seed],
  );
  return result.rows[0] ?? null;
}

/**
 * POST /v1/rounds/{seed}/continue-offer: Game Over began. Records the time on
 * the server (the pause starts now) and returns the video to show.
 */
export async function continueOffer(
  pool: pg.Pool,
  input: { userId: string; sessionId: string | null; seed: string; nowMs: number },
) {
  return withTransaction(pool, async (client) => {
    const seed = await lockSeed(client, input.seed, input.userId);
    const config = await configForUser(client, input.userId);
    if (seed.offline) throw new AuthError('continue_offline', 409);
    if (seed.used_at) throw new AuthError('round_finished', 409);
    if (seed.lives === null || !seed.max_continues) throw new AuthError('no_continue', 409);
    const latest =
      seed.issued_at.getTime() + START_LEAD_MS + 70000 + config.fair_play.round_tolerance_ms;
    if (input.nowMs > latest || seed.expires_at.getTime() <= input.nowMs) {
      throw new AuthError('round_over', 409);
    }

    await lockUserAds(client, input.userId);
    const offer = await currentOffer(client, input.seed);
    if (offer?.continued_at) throw new AuthError('continue_used', 409);
    // Sponsor first when a continue campaign is live with budget (flag off for now).
    if (!offer) {
      const sponsored = await sponsorContinue(client, input, seed, config);
      if (sponsored) return sponsored;
    } else if (offer.sponsor_view_id && offer.sponsor_status !== 'rejected') {
      return sponsorOfferAgain(client, offer.sponsor_view_id, seed);
    }
    const open =
      offer?.token &&
      (offer.status === 'verified' || (offer.status === 'issued' && offer.expires_at!.getTime() > input.nowMs));
    if (offer && open) {
      return { source: 'admob' as const, token: offer.token!, user_id: input.userId, lives: seed.continue_lives };
    }
    const view = await createAdView(client, {
      userId: input.userId,
      sessionId: input.sessionId,
      reward: 'continue',
      seed: input.seed,
      config,
      nowMs: input.nowMs,
    });
    if (offer) {
      await client.query('UPDATE round_continues SET ad_view_id = $2, sponsor_view_id = NULL WHERE seed = $1', [
        input.seed,
        view.id,
      ]);
    } else {
      await client.query(
        `INSERT INTO round_continues (seed, user_id, ad_view_id, lives_added, offered_at)
         VALUES ($1, $2, $3, $4, to_timestamp($5 / 1000.0))`,
        [input.seed, input.userId, view.id, seed.continue_lives, input.nowMs],
      );
    }
    return { source: 'admob' as const, token: view.token, user_id: input.userId, lives: seed.continue_lives };
  });
}

async function sponsorContinue(
  client: pg.PoolClient,
  input: { userId: string; seed: string; nowMs: number },
  seed: SeedForContinue,
  config: Awaited<ReturnType<typeof configForUser>>,
) {
  const country = await client.query<{ country: string }>('SELECT country FROM users WHERE id = $1', [
    input.userId,
  ]);
  const day = await localDay(client, config.timezone, input.nowMs);
  const campaign = await pickCampaign(client, {
    userId: input.userId,
    country: country.rows[0]!.country,
    config,
    placement: 'continue',
    day,
  });
  if (!campaign) return null;
  const view = await startView(client, {
    campaign,
    userId: input.userId,
    purpose: 'continue',
    seed: input.seed,
    day,
    nowMs: input.nowMs,
  });
  await client.query(
    `INSERT INTO round_continues (seed, user_id, sponsor_view_id, lives_added, offered_at)
     VALUES ($1, $2, $3, $4, to_timestamp($5 / 1000.0))`,
    [input.seed, input.userId, view.id, seed.continue_lives, input.nowMs],
  );
  return {
    source: 'sponsor' as const,
    view_id: view.token,
    video_url: campaign.video_url,
    video_ms: campaign.video_ms,
    lives: seed.continue_lives,
  };
}

async function sponsorOfferAgain(client: pg.PoolClient, viewId: string, seed: SeedForContinue) {
  const result = await client.query<{ token: string; video_url: string; video_ms: number }>(
    `SELECT v.token, c.video_url, c.video_ms
     FROM sponsor_video_views v JOIN sponsor_campaigns c ON c.id = v.campaign_id WHERE v.id = $1`,
    [viewId],
  );
  const row = result.rows[0]!;
  return {
    source: 'sponsor' as const,
    view_id: row.token,
    video_url: row.video_url,
    video_ms: row.video_ms,
    lives: seed.continue_lives,
  };
}

/**
 * POST /v1/rounds/{seed}/continue: after the server verified the video for
 * this seed, records the continue. Moves after it earn XP only.
 */
export async function continueRound(pool: pg.Pool, input: { userId: string; seed: string; nowMs: number }) {
  return withTransaction(pool, async (client) => {
    const seed = await lockSeed(client, input.seed, input.userId);
    if (seed.used_at) throw new AuthError('round_finished', 409);
    const offer = await currentOffer(client, input.seed);
    if (!offer) throw new AuthError('no_offer', 409);
    if (offer.continued_at) throw new AuthError('continue_used', 409);
    const config = await configForUser(client, input.userId);
    if (input.nowMs - offer.offered_at.getTime() > config.continue_max_pause_ms) {
      throw new AuthError('pause_too_long', 409);
    }
    const watched = offer.sponsor_view_id ? offer.sponsor_status === 'completed' : offer.status === 'verified';
    if (!watched) throw new AuthError('video_not_verified', 409);
    await client.query(
      `UPDATE round_continues SET continued_at = to_timestamp($2 / 1000.0) WHERE seed = $1`,
      [input.seed, input.nowMs],
    );
    return { lives_added: seed.continue_lives };
  });
}
