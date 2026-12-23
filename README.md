# THE LAST BELL: Campus Nightmare

An original browser-based 3D campus survival horror game by **JOSHUA B CONDES**.

## Run locally or in Google AI Studio

Requires Node.js 22.18+ and a browser supporting WebGL (WebGPU is optional).

```sh
npm ci
npm run dev
```

Production: `npm run build`, then run `npm start` with `NODE_ENV=production`.
The Express server serves the built frontend and the live `/ws` multiplayer endpoint together.
Do not deploy only the static frontend if multiplayer is required. The server respects the
host's `PORT` environment variable. `/api/health` is available for monitoring.

## Gameplay

Choose Normal, Hard or Nightmare for solo play. A co-op room needs at least two connected,
ready players. Gather three access cards and two fuses, solve the electrical circuit,
restore generator power, engage both wing breakers, retrieve Security's exit key and
escape through the actual north gate.

Desktop: WASD/arrows, mouse look (click the viewport), E interact, Shift sprint, Space jump,
C crouch, F flashlight, V camera, M map, Tab inventory, Esc menu. For push-to-talk, hold T.
On touch devices use the thumbstick, look area and action buttons.

Voice chat requires browser microphone permission and a secure context; configured TURN
credentials may be needed for peers behind restrictive networks. Firebase sign-in and
persistence rely on the existing project's configuration and security rules. Co-op rooms
live in server memory, so server restarts or separate instances are not seamless reconnects.

## Verification

```sh
npm run lint
npm run build
npm test
```

The tests cover the shared objective/exit rules and a real WebSocket co-op match startup,
readiness, rejected remote pickup, session restoration, and session impersonation rejection.
The original 3D models, uploaded texture/audio assets and Firebase settings remain in the
repository. Test browser performance and microphone behavior on target phones and PCs
before publishing a multiplayer production deployment.

## Campus exploration & reconnaissance

- Ground campus, 2F academic terrace, 3F laboratories, 4F records/observatory.
  Use the west switchback stairs or select a lift destination with keys 1–4 / touch buttons.
  Elevator movement, landing interlocks and door obstructions are synchronized in co-op.
- Real masonry apertures, glazed windows, swing doors, upper-room furnishings, and floor-aware pickups.
- Restore generator power, then interact with the CCTV console inside the Security Office.
  Q/E cycle feeds, R exits; the mobile/desktop camera selector shows all covered rooms.
- Collect the recon drone in the Computer Lab. R deploys/recalls; WASD/touch stick and look steer.
  Flight is restricted to the deployment floor, 22m signal radius, and a 95-second charge.
  Batteries recharge the drone; your character remains physically vulnerable during inspection.
- Collect the motion scanner in EE Lab; G reports detected motion within 28m, with a 12s cooldown.
- Warden uses an original articulated procedural rig with an actual stride and chase animation.
  The Warden's existing AI patrol remains ground-floor. Recon views and drone flight are local
  to the operator; teammate/monster positions in the feeds are from the real co-op simulation.

Run the automated building geometry, lift state machine, camera coverage, tool ownership and
Warden joint animation checks with `npm test`. A full visual playthrough on a GPU-equipped
browser is still needed before production release.
