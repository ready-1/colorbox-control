# ColorBox Control

This project turns an Apple Mac mini into a lightweight control server for an AJA ColorBox. The server hosts the iPad UI, generates a live dynamic 3D LUT from the grading controls, and streams that LUT to `lut3d_1` on the ColorBox.

## Mac Mini Deployment

From the repo root on the Mac mini, run:

```bash
./install-mac-mini.sh
```

That script will:

- install root and client dependencies
- run the server test suite
- build the client bundle
- install the `launchd` service
- start the service and print the local/network URLs

If you prefer the manual steps, they are:

1. Install dependencies:

```bash
npm install
cd client && npm install
cd ..
```

2. Build the client bundle the server will host:

```bash
npm run build
```

3. Install the launchd service so it starts at boot and restarts automatically:

```bash
sudo npm run install:service
```

You can also do build + install in one step:

```bash
npm run setup:mac-mini
```

The installer creates a system service named `com.colobox.control` in `/Library/LaunchDaemons`, configured to:

- start when the Mac boots
- restart automatically if the Node process exits
- serve the UI on port `3001`

Logs are written to:

- `/Users/bob/dev/colobox-control/data/logs/server.stdout.log`
- `/Users/bob/dev/colobox-control/data/logs/server.stderr.log`

## Disconnect Behavior

The UI now has a `Disconnect` button. Disconnecting:

- leaves the current ColorBox look in place
- stops the app from sending any more grade, bypass, or save commands
- keeps the last IP and grade in the server state
- requires an explicit reconnect before the surface becomes active again

This is the safe "walk away" mode for the iPad surface.

## Service Removal

To remove the launchd service:

```bash
sudo npm run uninstall:service
```
