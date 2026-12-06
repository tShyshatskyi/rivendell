# Use Rivendell from your tablet or another laptop

Rivendell runs on your PC: the tutor, your courses and Claude Code live there. Your tablet or second laptop is a
screen and a pen for it, at home or anywhere else (KSE, a café).

The connection goes through **Tailscale**, a free private network between your own devices. Nothing is opened to the
internet: only devices signed in to your Tailscale account can even find the PC. On top of that, Rivendell asks each
new device to be **paired once** with a code from the PC.

You set this up once. It takes about 15 minutes.

---

## 1. Install Tailscale on the PC

1. Open <https://tailscale.com/download/windows>, download and run the installer.
2. When the Tailscale icon appears in the taskbar tray (bottom right, maybe under the `^` arrow), click it and
   **Log in**. Use an account you'll also use on the tablet (Google, Microsoft or GitHub).
3. The icon should say **Connected**.

## 2. Turn on secure addresses (once, in the browser)

1. Open the admin console: <https://login.tailscale.com/admin/dns>.
2. Check that **MagicDNS** is enabled (it is on by default for new accounts; if not, press **Enable MagicDNS**).
3. Scroll to **HTTPS Certificates** and press **Enable HTTPS**. Confirm.

This gives your PC an address like `https://your-pc.tail1234.ts.net` with a real certificate.

## 3. Connect Rivendell to that address

1. Start Rivendell on the PC as usual (`npm start` in the project folder). Keep that window open.
2. Open **PowerShell** (Start → type `PowerShell`) and run:

   ```
   tailscale serve --bg http://127.0.0.1:4646
   ```

   It prints your address, for example `https://your-pc.tail1234.ts.net/`. The `--bg` part makes it stay on, also
   after a restart of the PC.
3. Check it any time:

   ```
   tailscale serve status
   ```

4. To turn it off:

   ```
   tailscale serve reset
   ```

In Rivendell, open **⚙ Settings**. Under *Other devices* you should now see your address with a **green dot**
("Reachable at …"). The first time can take up to a minute, while Tailscale gets the certificate.

## 4. Keep the PC awake

If the PC sleeps, the tablet can't reach it.

1. **Settings → System → Power & battery → Screen, sleep, & hibernate timeouts**.
2. Set **When plugged in, put my device to sleep after** to **Never**. (The screen may still turn off; that's fine.)
3. If the PC is a laptop and you close its lid: **Control Panel → Hardware and Sound → Power Options → Choose what
   closing the lid does** → *When I close the lid, Plugged in*: **Do nothing**.

## 5. Install Tailscale on the tablet or laptop

- **iPad / iPhone:** App Store → *Tailscale*. **Android:** Google Play → *Tailscale*. **Windows / Mac laptop:**
  <https://tailscale.com/download>.
- Log in with **the same account** as on the PC and switch the connection **on**.

## 6. Pair the device (once per device)

1. On the **PC**: Rivendell → **⚙ Settings → Connect a device**. A QR code and an 8-letter code appear. They work
   once, for 5 minutes.
2. On the **tablet**: point the camera at the QR code and open the link. (No camera? Open
   `https://your-pc.tail1234.ts.net/pair` in the browser and type the code.)
3. Give the device a name (for example *iPad*) and press **Connect**.
4. Rivendell opens. On the PC, Settings now says "✓ iPad is connected".

From now on just open your address on that device. Tip: add it to the home screen (Safari: Share → *Add to Home
Screen*; Chrome: ⋮ → *Add to Home screen*).

**One screen at a time.** When you open Rivendell on the tablet, the PC's window shows "Rivendell is open on iPad —
Use here". Press **Use here** to switch back. Your lesson and board stay as they were.

## 7. Use the tablet as the board, next to the PC

Instead of moving the whole lesson to the tablet, you can keep the chat on the PC and write on the tablet:

1. On the paired tablet (for example a Yoga 2-in-1 folded as a tablet, with its pen), open your Rivendell address
   with `?board` at the end, e.g. `https://your-pc.tail1234.ts.net/?board`. Or: ⚙ Settings → **Use it as the board
   only**. The tablet remembers this.
2. The tablet shows only the board, with Check / Hint / My space / Next on the right (⇄ moves them left) and the
   tutor's latest words at the bottom (tap to read all of it).
3. The PC keeps the chat, the plan and a live, read-only copy of the board that follows the tutor.
4. Close the tablet's page and the board comes back to the PC, with everything you wrote.

To use the tablet as the whole app again: ⚙ Settings → **Use it as the whole app**.

## 8. Remove a device

Lost the tablet or sold the laptop? On the PC: **⚙ Settings → Other devices →** press **Remove** next to it. It is
disconnected at once and needs a new pairing to come back. (You can also remove the device from your Tailscale
account at <https://login.tailscale.com/admin/machines>.)

---

## Troubleshooting

| What you see | What to do |
|---|---|
| Settings: "Tailscale isn't set up on this PC" | Step 1: Tailscale is not installed or not logged in on the PC. Restart Rivendell after installing. |
| Settings: grey dot, "not reachable yet" | Step 3: run `tailscale serve status`. If it shows nothing, run the `tailscale serve --bg …` command again. Is Rivendell running? |
| The tablet's browser says the site can't be reached | Is Tailscale **on** on the tablet, with the same account? Is the PC awake and Rivendell running? |
| Certificate warning on the very first visit | Wait a minute and reload: the certificate is still being issued. Step 2 must be done. |
| "Pair this device first" | This device isn't paired (or was removed). Do step 6. |
| "This code no longer works" | Codes work once and for 5 minutes. Make a new one on the PC. |
| "Too many tries" | After 5 wrong codes pairing is locked for 5 minutes. Wait, then make a new code. |
| "This device was removed" | It was removed in Settings. Pair it again (step 6). |

**Why two locks?** Whoever opens Rivendell controls the coding agent on your PC, which can read files and run
commands. Tailscale keeps strangers from reaching the PC; pairing makes sure that even another device on your
Tailscale account gets in only after you approve it on the PC.
