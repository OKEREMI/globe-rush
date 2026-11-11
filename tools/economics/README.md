# Economics simulator

`docs/economics-simulator.xlsx` (prompt 22) is built by `build_simulator.py` (Python 3, standard library only):

```bash
python3 tools/economics/build_simulator.py
```

Open the workbook in Excel or Google Sheets and change the **yellow cells on the Inputs sheet**: daily players and how often they play, rewarded and interstitial views and eCPM, the naira rate, the ad network's payment delay, sponsor funding, offerwall completions, revenue and share, play-reward RP, the RP rate, minimum payout, fees and fraud loss. The **Results** sheet (read only) recalculates: revenue by stream, total payouts, the payout ratio against the 40% guardrail, what light, regular and heavy players earn, the share reaching the minimum payout, and the working capital needed while the ad network pays late. Each result shows its formula next to it.

Starting values are placeholders. Replace them with AdMob figures, sponsor deals and pilot numbers. To change the model itself (add an input or a result), edit `INPUTS` or `OUTPUTS` in the script and run it again; the script checks every formula before writing.
