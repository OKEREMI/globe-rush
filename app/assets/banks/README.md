# Bank logos (not bundled yet)

The bank picker can show a logo beside each of the 9 most-used banks. Logos
appear only while the remote-config flag `bank_logos` is on, and it stays
**off until the lawyer approves** (outreach pack, lawyer question 19). Until
then every bank shows a coloured circle with its initials.

No logo files are bundled yet. The only files that could be downloaded from
the banks' own websites were wide wordmarks (logo plus name), which don't fit
a 40-point circle, and six of the nine sites refuse automated downloads.
Proper square marks should come from each bank's brand kit or media team,
ideally with written permission.

## Adding a logo

1. Square PNG, 192 x 192 pixels, the mark centred on a plain background
   that suits a circle crop. Name it by the Flutterwave bank code:

   | Bank        | Code   | File            |
   | ----------- | ------ | --------------- |
   | OPay        | 100004 | `100004.png`    |
   | PalmPay     | 100033 | `100033.png`    |
   | Moniepoint  | 090405 | `090405.png`    |
   | Kuda        | 090267 | `090267.png`    |
   | GTBank      | 058    | `058.png`       |
   | Access Bank | 044    | `044.png`       |
   | Zenith Bank | 057    | `057.png`       |
   | First Bank  | 011    | `011.png`       |
   | UBA         | 033    | `033.png`       |

2. Record where it came from in `SOURCES.md` here: the bank's page or the
   person who sent it, the date, and the file's SHA-256.
3. Add `- assets/banks/` under `assets:` in `app/pubspec.yaml`.
4. Add the code and path to `BankLogos.files` in
   `lib/features/wallet/bank_avatar.dart`.
5. Run the golden tests and look at the bank picker images.

Files are bundled in the app: no logo is ever loaded from another website.
