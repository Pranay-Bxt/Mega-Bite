# What you need to set up

Already done on your laptop: Node v26, Tailscale (laptop `sam` + your iPhone on the same tailnet).

## Before Milestone 1 (needed to test photo analysis)

1. **Install Ollama for Windows** from ollama.com (it adds itself to startup and runs in the tray).
2. **Pull the vision model** (~6 GB download):
   ```powershell
   ollama pull qwen2.5vl:7b
   ```
3. **Make Ollama handle one request at a time** (prevents VRAM spikes), then quit Ollama from the tray and start it again:
   ```powershell
   setx OLLAMA_NUM_PARALLEL 1
   ```
   ```powershell
   setx OLLAMA_MAX_LOADED_MODELS 1
   ```
4. **Keep the laptop awake when plugged in** (otherwise the app is unreachable whenever the lid closes):
   ```powershell
   powercfg /setacvalueindex SCHEME_CURRENT SUB_BUTTONS LIDACTION 0
   ```
   ```powershell
   powercfg /change standby-timeout-ac 0
   ```
   ```powershell
   powercfg /setactive SCHEME_CURRENT
   ```

## Before using it from the iPhone (end of Milestone 1)

5. **Turn on HTTPS in Tailscale**: Tailscale admin console → DNS → make sure **MagicDNS** is on and enable **HTTPS Certificates**.
6. **Expose the app on the tailnet** (one time; it survives reboots):
   ```powershell
   tailscale serve --bg --https=3000 http://localhost:3000
   ```
   `tailscale serve status` shows your `https://sam.<tailnet>.ts.net:3000` URL (the same port number as the app, so each local app keeps its own port: Mega-Bite 3000, Bankai 4100). On home Wi-Fi without Tailscale, use `http://<laptop-ip>:3000` (needs `HOST=0.0.0.0`).
7. **On the iPhone**: open the Tailscale app and make sure it's connected (it was offline for 4 days). Open the URL in **Safari** → Share → **Add to Home Screen**.

### Also on home Wi-Fi without Tailscale (optional)

Add `HOST=0.0.0.0` to the `.env` file in the project folder and restart the app. On the same Wi-Fi, open `http://<laptop-ip>:3000` (find the IP with `ipconfig`, e.g. 192.168.0.153). Windows must treat the Wi-Fi as a **Private** network and allow Node.js through the firewall on private networks. There is no login: anyone on your Wi-Fi can open it. It is plain http, so the iPhone treats it as a normal web page; use the Tailscale address for the home-screen app.

## Food database (for accurate calories)

8. **Load the USDA food data** (free, no account; about 10 MB). Download the two CSV zips from https://fdc.nal.usda.gov/download-datasets — **SR Legacy** (April 2018) and the newest **Foundation Foods** — and unzip both anywhere inside the project's `data/usda` folder. Then run, from the project folder:
   ```powershell
   npm run seed:usda -w server
   ```
   It prints about 8,290 foods in a couple of seconds. Run it again any time you download a newer Foundation Foods file; it replaces the old data. Without it, meals still work but use the model's own (usually low) calorie estimates.

## Ongoing
- The server starts itself at login (Task Scheduler task installed by a script in M1).
- Desktop icon: `powershell -ExecutionPolicy Bypass -File scripts\install-shortcut.ps1` puts a "Mega-Bite App" icon on the desktop that opens the app in its own window. Delete the icon to remove it.
- Backups go to `data/backups/` daily; copy that folder somewhere else occasionally (external drive) if you want protection from disk failure.
