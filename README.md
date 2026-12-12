# CognitiveAid

CognitiveAid is a research prototype for practising attention and working memory through short sequence-recall games. The current Android app adapts the game to the player’s age, saves results across devices, and gives authorised staff a dashboard for reviewing student performance.

[Android build guide](mobile/README.md) · [Firebase setup](firebase-backend/README.md) · [Semester report (PDF)](docs/semester-report/CognitiveAid-Semester-Report-LaTeX.pdf) · [LaTeX source](docs/semester-report)

## Android app · 2.0.7

| Feature | How it works |
| --- | --- |
| **Younger pyramid** | Children under 10 start with one triangle and can progress to four. The game introduces reverse recall and a 120° turn as the player builds a streak. It includes spoken instructions, visual cues and a mute option. |
| **Grid and moving Objects** | Players aged 10 and older can recall cells in order, reverse them, follow a rotation, or enter associated letters. Objects mode uses four moving shapes at level 2 and adds targets as difficulty increases, up to nine. |
| **Accounts and saved progress** | Registration uses a name, age, unique User ID and password. A parent or guardian confirms accounts for players under 10. Results save locally first and can sync to the same account on another device. |
| **Student Analytics** | Players see their own history in **My Results**. Admins and Specialists can search, sort and filter the student directory, review completed trials, and export chart data as CSV. Staff practice accounts are excluded from the directory. |

| Android sign-in | Moving Objects | Younger pyramid |
| :---: | :---: | :---: |
| <img src="docs/semester-report/figures/report-sign-in.png" alt="Android sign-in with User ID and password" width="175"> | <img src="docs/semester-report/figures/objects-level-2.png" alt="Four moving shapes in a level-two Objects round" width="175"> | <img src="docs/semester-report/figures/pyramid-sound-on.png" alt="Six-triangle pyramid during recall with sound enabled" width="175"> |

The sign-in screen is from 2.0.7. The Objects and pyramid screenshots are from the 2.0.5 development build.

## Build and run

Use Node.js 24, Java 21 and the Android SDK. Follow the [Android build guide](mobile/README.md) to install the required SDK packages and start a phone or emulator.

```bash
git clone https://github.com/abdulrm624/CognitiveAid.git
cd CognitiveAid/mobile
npm ci
npm run android
```

The app connects to the default CognitiveAid organisation on first launch. To use a separate Firebase project, follow the [Firebase setup guide](firebase-backend/README.md) and enter its HTTPS setup link under **Change organisation**.

## Results and verification

The staff dashboard shows response time by round, level progression, accuracy by game mode, peak level per session, inactivity durations, and average response time by level. The [semester report](docs/semester-report/CognitiveAid-Semester-Report-LaTeX.pdf) defines the metrics and documents the gameplay rules and verification scope.

Version 2.0.7 passed 156 mobile tests, 10 Firebase emulator tests, TypeScript checking and lint. The measured outcomes describe in-game performance. Clinical interpretation would require separate validation.

## Desktop and web prototypes

The original [Python desktop app](btp1.py) uses Tkinter, Pillow and Matplotlib. It saves local JSON results and supports Grid and Objects modes. From the repository root, activate a Python virtual environment, then run:

```bash
python -m pip install pillow matplotlib
python btp1.py
```

On Ubuntu, install `python3-tk` if Tkinter is missing. The [web prototype](web/) is also available as a [browser demo](https://cognitive-aid-game.vercel.app/). For the original desktop demonstration, see the [primary video](https://iiithydstudents-my.sharepoint.com/:v:/g/personal/sudershan_sarraf_students_iiit_ac_in/IQA5VUva31DwS66vEBaQt655AT1UEktw8P2c4sj9i78-Nbo) or the [backup video](https://drive.google.com/file/d/1ILlg35kHZtP4CaZOwcwYLzSh4hcMC2Nk/view?usp=sharing). The [previous-semester report](CognitiveAid.pdf) documents the desktop prototype.

## Repository layout

| Path | Contents |
| --- | --- |
| [`mobile/`](mobile/) | Expo and React Native app, game engines, assets and tests |
| [`firebase-backend/`](firebase-backend/) | Firestore rules, indexes, staff management and emulator tests |
| [`docs/semester-report/`](docs/semester-report/) | Current semester report, LaTeX source and figures |
| [`btp1.py`](btp1.py), [`shapes/`](shapes/), [`web/`](web/) | Original desktop and web implementations |

## Authors

- Abdul Rahman Mujtaba (2023102024)
- Sudershan Sarraf (2023102015)

This project is intended for educational, research, and experimental purposes.
