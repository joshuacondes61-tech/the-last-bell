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
