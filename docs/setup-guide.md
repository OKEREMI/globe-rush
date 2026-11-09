# Globe Rush — Beginner Setup Guide (VS Code + WSL + Claude Code)

Follow these six steps in order, copying each command into the VS Code terminal (Ubuntu/WSL) unless it says PowerShell. Expect setup to take 1–2 hours, mostly downloads. Tick the boxes as you go.

## Step 1: Check WSL and open your folder

Your project should live inside Ubuntu (the WSL side), not on drive C. Builds and installs run many times faster there.

**1.1 Check you're on WSL 2.** Open **PowerShell** on Windows and run:

```powershell
wsl -l -v
```

The VERSION column next to Ubuntu should say **2**. If it says 1, run `wsl --set-version Ubuntu 2` (use the exact name shown in the list).

**1.2 Find your folder.** In the VS Code terminal, go into the folder you created and run:

```bash
pwd
```

- If it starts with `/home/...`, you're good. Skip to 1.3.
- If it starts with `/mnt/c/...`, your folder is on drive C. Move it into Ubuntu (replace the path with yours):

```bash
mkdir -p ~/projects
cp -r /mnt/c/Users/YOURNAME/path/to/globe-rush ~/projects/globe-rush
cd ~/projects/globe-rush
```

From now on this guide calls your folder `~/projects/globe-rush`. Use your real path if it's different.

**1.3 Open VS Code inside WSL.**

```bash
cd ~/projects/globe-rush
code .
```

Check the bottom-left corner of VS Code: it should show **WSL: Ubuntu**. If it doesn't, install the WSL extension (Step 2) and run `code .` again.

- [ ] WSL version is 2
- [ ] Folder is under `/home/...`
- [ ] VS Code shows "WSL: Ubuntu" bottom-left

## Step 2: Install VS Code extensions

Open the Extensions panel (Ctrl+Shift+X), search each name, and click **Install in WSL: Ubuntu** (not just "Install"), so it works inside your project.

| Extension | Publisher | Why you need it | Required? |
| --- | --- | --- | --- |
| WSL | Microsoft | Connects VS Code to Ubuntu (install on Windows side) | Yes |
| Flutter | Dart Code | Run, debug and hot-reload the Flutter app; installs **Dart** too | Yes |
| Claude Code | Anthropic | Claude Code panel inside VS Code, shows its file changes as diffs | Yes |
| ESLint | Microsoft | Flags mistakes in the TypeScript server code | Yes |
| Prettier - Code formatter | Prettier | Formats code neatly on save | Yes |
| GitLens | GitKraken | See who changed what and when; easier history | Recommended |
| Error Lens | Alexander | Shows errors right on the line where they happen | Recommended |
| SQLTools + SQLTools PostgreSQL/Cockroach Driver | Matheus Teixeira | Look inside your local database | Optional |
| DotENV | mikestead | Colours `.env` files so settings are easier to read | Optional |

**Turn on format-on-save:** press Ctrl+, , search "format on save", tick it. Then search "default formatter" and choose Prettier.

- [ ] Required extensions installed in WSL
- [ ] Format on save turned on

## Step 3: Install basic tools, Git, Node.js and databases

When asked for a password, type your Ubuntu password (nothing shows as you type; that's normal) and press Enter.

**3.1 Update Ubuntu and install basics**

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y git curl unzip zip xz-utils build-essential ca-certificates
```

**3.2 Set up Git with your name and email**

```bash
git config --global user.name "Your Name"
git config --global user.email "you@example.com"
git config --global init.defaultBranch main
```

**3.3 Install Node.js (for the server) using nvm**

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
source ~/.bashrc
nvm install --lts
node -v
npm -v
```

You should see two version numbers. If `nvm` is "not found", close the terminal, open a new one and run `nvm install --lts` again.

**3.4 Install PostgreSQL (database) and Redis (fast cache)**

```bash
sudo apt install -y postgresql redis-server
sudo service postgresql start
sudo service redis-server start
sudo -u postgres createuser --superuser $USER
createdb globerush_dev
```

Check both work:

```bash
psql globerush_dev -c "select 1;"
redis-cli ping
```

You should see a table with `1` and the word `PONG`.

WSL doesn't start these automatically. Each time you restart your computer, run:

```bash
sudo service postgresql start && sudo service redis-server start
```

- [ ] Git configured
- [ ] `node -v` shows a version
- [ ] `psql` returns 1 and Redis returns PONG

## Step 4: Install Flutter and Android tools, then connect your phone

You'll build the app in Ubuntu and run it on a real Android phone. This is the longest step; take it slowly.

**If your phone can't connect by USB or wireless debugging:** skip steps 4.5 to 4.7. Preview the app in a desktop window with `flutter run -d linux`, and test on your phone by installing a debug APK (see 6.3). The Linux window is for development only and never ships.

For the Linux preview, also install:

```bash
sudo apt install -y clang cmake ninja-build pkg-config libgtk-3-dev libsecret-1-dev
```

**4.1 Install Java 17 and Linux packages Flutter needs**

```bash
sudo apt install -y openjdk-17-jdk libglu1-mesa
java -version
```

**4.2 Install Flutter**

```bash
mkdir -p ~/development
git clone https://github.com/flutter/flutter.git -b stable ~/development/flutter
echo 'export PATH="$HOME/development/flutter/bin:$PATH"' >> ~/.bashrc
source ~/.bashrc
flutter --version
```

The first `flutter` command downloads more files; wait for it to finish.

**4.3 Install the Android command-line tools**

1. On Windows, open [developer.android.com/studio](https://developer.android.com/studio), scroll to **Command line tools only**, and download the **Linux** zip. It lands in your Windows Downloads folder.
2. Back in the terminal (replace YOURNAME with your Windows user name):

```bash
mkdir -p ~/Android/Sdk/cmdline-tools
unzip /mnt/c/Users/YOURNAME/Downloads/commandlinetools-linux-*.zip -d ~/Android/Sdk/cmdline-tools
mv ~/Android/Sdk/cmdline-tools/cmdline-tools ~/Android/Sdk/cmdline-tools/latest
echo 'export ANDROID_HOME="$HOME/Android/Sdk"' >> ~/.bashrc
echo 'export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$PATH"' >> ~/.bashrc
source ~/.bashrc
```

3. Install the Android pieces and accept the licences (type `y` each time it asks):

```bash
sdkmanager "platform-tools" "platforms;android-35" "build-tools;35.0.0"
flutter config --android-sdk ~/Android/Sdk
flutter doctor --android-licenses
```

**4.4 Check everything**

```bash
flutter doctor
```

You want a green tick next to **Flutter** and **Android toolchain**, plus **Linux toolchain** if you use the desktop preview. Warnings about Chrome or Android Studio are fine to ignore. If it asks for a different platform or build-tools version, install the one it names with `sdkmanager`.

**4.5 Prepare your phone**

1. Settings → About phone → tap **Build number** 7 times until it says you're a developer.
2. Settings → System → Developer options → turn on **USB debugging**.
3. Plug the phone into your computer with a USB cable that supports data.

**4.6 Pass the phone through to Ubuntu (USB to WSL)**

WSL can't see USB devices by itself. Microsoft's free tool usbipd fixes that.

One time only, in **PowerShell as Administrator**:

```powershell
winget install --interactive --exact dorssel.usbipd-win
```

Then, still in PowerShell (Admin), find your phone and share it:

```powershell
usbipd list
usbipd bind --busid 2-3
usbipd attach --wsl --busid 2-3
```

Replace `2-3` with the BUSID shown next to your phone in `usbipd list`. You run `bind` once per phone; run `attach` every time you plug the phone in.

**4.7 Confirm Ubuntu sees the phone**

```bash
adb devices
flutter devices
```

The phone shows a pop-up asking to allow USB debugging: tap **Allow**. Your phone should now appear in both lists.

- [ ] `flutter doctor` shows Flutter and Android toolchain ticks
- [ ] Phone appears in `flutter devices` (or you're using the Linux preview and APK route)

## Step 5: Put the project files in place

Everything is in the `globe-rush.zip` you downloaded. Claude Code will create the `app`, `server` and `admin` folders itself in milestone M0.

**5.1 Unzip into your project folder** (replace YOURNAME; the zip is in your Windows Downloads folder):

```bash
cd ~/projects
unzip -o /mnt/c/Users/YOURNAME/Downloads/globe-rush.zip
cd ~/projects/globe-rush
ls -a
ls docs
```

You should see `CLAUDE.md`, `README.md`, `.gitignore` and `docs` in the first list, and the spec files in `docs`.

If your folder has a different name, unzip somewhere else and copy the contents in instead:

```bash
unzip -o /mnt/c/Users/YOURNAME/Downloads/globe-rush.zip -d /tmp/gr
cp -r /tmp/gr/globe-rush/. ~/projects/YOUR-FOLDER/
```

**5.2 Start Git (your save history)**

```bash
cd ~/projects/globe-rush
git init
git add .
git commit -m "Add plan docs and CLAUDE.md"
```

Optional: create an empty private repository on GitHub and follow its "push an existing repository" commands, so your code is backed up online.

- [ ] `CLAUDE.md` in the project root
- [ ] Docs in `docs/`
- [ ] First Git commit made

## Step 6: Start building with Claude Code

Claude Code reads CLAUDE.md automatically. You guide it one milestone at a time and check its work.

**6.1 Start Claude Code in your project**

```bash
cd ~/projects/globe-rush
claude
```

(Or open the Claude Code panel from the VS Code sidebar.)

**6.2 Your first message (milestone M0)** — copy and paste:

```text
We are starting milestone M0 (Project setup) from docs/build-plan.md.
Read CLAUDE.md, docs/technical-spec.md and docs/build-plan.md first.
Then propose a plan and the folders/files you will create for:
- /app: a new Flutter app (Android target, minSdk 24, plus Linux desktop enabled for preview only) that shows a blank home screen. Make sure phone-only plugins added later won't break the Linux preview.
- /server: a TypeScript Node API with a /health endpoint, connected to local PostgreSQL (database globerush_dev) and Redis
- /admin: an empty placeholder
- tests and a simple GitHub Actions CI
I'm a beginner: explain each command you want me to run and wait for my OK before installing anything.
```

**6.3 Check M0 is done**

```bash
cd ~/projects/globe-rush/app && flutter run
```

The blank app should open on your phone. If your phone can't connect, preview it with `flutter run -d linux`, then build an APK and copy it to Windows (replace YOURNAME):

```bash
flutter build apk --debug --target-platform android-arm,android-arm64
cp build/app/outputs/flutter-apk/app-debug.apk /mnt/c/Users/YOURNAME/Downloads/
```

Move the file to your phone, open it and allow the install. Debug APKs are large and slow, so don't use one to judge the 30 MB or 60 fps targets.

In a second terminal (click + in the terminal panel):

```bash
cd ~/projects/globe-rush/server && npm run dev
curl http://localhost:3000/health
```

(Use the port Claude Code tells you if it's not 3000.) Then save your progress:

```bash
cd ~/projects/globe-rush
git add . && git commit -m "M0: project setup"
```

**6.4 Every milestone after that**

1. Start a fresh Claude Code session (`/clear` or a new terminal).
2. Tell it the milestone and the spec files to read, e.g. "We're on M1. Read docs/technical-spec.md (Data model, API endpoints) and docs/prompt-pack.md prompts 2, 5 and 13."
3. Paste the prompts one at a time; ask for a plan before code.
4. Run the app and tests; check the "done when" list in docs/build-plan.md.
5. Commit with Git.

**Your daily start-up routine**

```bash
sudo service postgresql start && sudo service redis-server start
cd ~/projects/globe-rush && code .
```

Plug in your phone, then in PowerShell (Admin): `usbipd attach --wsl --busid 2-3`.

### Fixes for common problems

| Problem | Fix |
| --- | --- |
| `command not found` right after installing something | Run `source ~/.bashrc` or open a new terminal |
| `flutter devices` doesn't show the phone | Re-run `usbipd attach` in PowerShell (Admin); unlock the phone and tap Allow; try another USB cable |
| `adb devices` says "unauthorized" | Unplug, replug, accept the pop-up on the phone; or run `adb kill-server` then `adb devices` |
| `psql: connection refused` | `sudo service postgresql start` |
| `flutter doctor` says licences not accepted | `flutter doctor --android-licenses` and type `y` |
| Everything is very slow | Your project is probably under `/mnt/c`. Move it to `~/projects` (Step 1.2) |
| VS Code bottom-left doesn't say WSL | Close VS Code, run `code .` from the Ubuntu terminal |
| Claude Code wants to do something you don't understand | Ask it "explain this in simple terms before you run it" |

- [ ] M0 app runs on your phone
- [ ] `/health` answers
- [ ] M0 committed
