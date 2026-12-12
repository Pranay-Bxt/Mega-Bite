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
   tailscale serve --bg http://localhost:3000
   ```
   `tailscale serve status` shows your `https://sam.<tailnet>.ts.net` URL.
7. **On the iPhone**: open the Tailscale app and make sure it's connected (it was offline for 4 days). Open the URL in **Safari** → Share → **Add to Home Screen**.

## Before Milestone 3

8. **Download USDA FoodData Central** "SR Legacy" and "Foundation Foods" CSV zips from fdc.nal.usda.gov (free, no account). The seed script will read them from a folder; I'll tell you where.

## Ongoing
- The server starts itself at login (Task Scheduler task installed by a script in M1).
- Backups go to `data/backups/` daily; copy that folder somewhere else occasionally (external drive) if you want protection from disk failure.
