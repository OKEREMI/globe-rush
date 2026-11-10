import { randomBytes } from 'node:crypto';
import type pg from 'pg';
import type { CountryConfig } from '../config/config.schema.js';

// Direct sponsor videos (decision E8, flag `sponsored_videos`, off). Played in
// our own player, never an ad-network SDK. This file never touches points.

type Db = pg.Pool | pg.PoolClient;

export type Placement = 'continue' | 'rp_offer';

export interface CampaignRow {
  id: string;
  video_url: string;
  video_ms: number;
  rp_per_view: number;
  daily_cap_per_user: number;
}

/**
 * A live campaign for this placement with views left in its budget and under
 * the player's daily cap, or null. Always null while the flag is off.
 */
export async function pickCampaign(
  db: Db,
  input: { userId: string; country: string; config: CountryConfig; placement: Placement; day: string },
): Promise<CampaignRow | null> {
  if (!input.config.flags.sponsored_videos) return null;
  const result = await db.query<CampaignRow>(
    `SELECT c.id, c.video_url, c.video_ms, c.rp_per_view, c.daily_cap_per_user
     FROM sponsor_campaigns c
     WHERE c.country = $1 AND c.placement = $2 AND c.status = 'live' AND c.views_used < c.budget_views
       AND (c.placement <> 'rp_offer' OR c.spent_rp + c.rp_per_view <= c.budget_rp)
       AND (SELECT count(*) FROM sponsor_video_views v
            WHERE v.campaign_id = c.id AND v.user_id = $3 AND v.local_day = $4) < c.daily_cap_per_user
     ORDER BY c.created_at
     LIMIT 1`,
    [input.country, input.placement, input.userId, input.day],
  );
  return result.rows[0] ?? null;
}

/** Records a single-use view id for one play of a sponsor video. */
export async function startView(
  client: pg.PoolClient,
  input: { campaign: CampaignRow; userId: string; purpose: Placement; seed?: string; day: string; nowMs: number },
): Promise<{ id: string; token: string }> {
  const token = randomBytes(18).toString('base64url');
  const result = await client.query<{ id: string }>(
    `INSERT INTO sponsor_video_views (campaign_id, user_id, token, purpose, seed, local_day, started_at)
     VALUES ($1, $2, $3, $4, $5, $6, to_timestamp($7 / 1000.0))
     RETURNING id`,
    [input.campaign.id, input.userId, token, input.purpose, input.seed ?? null, input.day, input.nowMs],
  );
  return { id: result.rows[0]!.id, token };
}
