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

- Use the south entrance behind spawn or either north arcade for University Walk. The 132 × 108 metre grounds include eight annexes and two courts with supply pickups and cameras.
- The vector map supports 1× to 5× zoom, dragging and Find me. Mint lines mark campus entrances.
- Settings → Accessibility & Comfort → VHS / CRT adds scanlines and grain behind the HUD. Reduced Motion or Reduced Flashing keeps the grain still.

- Solo Survival and co-op begin in a blackout. Use the flashlight until the generator is restored.
- Practice starts in the south visitor plaza. Press E or tap the hand to speak to Officer Reyes. Request the RFID pass and tap it to enter. Scan again from the campus side to leave. Each player has their own visitor pass and crossing. The emergency exit still requires its mission objectives.
- In Practice, follow the S marker to Mika and the I marker to Prof. Santos in Student Commons. Select a reply to ask for directions or borrow the recon drone. The map marks the guard with G. Both sides of the eight annexes have entrances.
- Solo Practice keeps the mission without hunters. Free Explore starts powered with tools and no hunters.
- Settings lets you scale the movement stick and action buttons separately from 75% to 140%.
- 24 floors from the ground campus to the Sky Observatory. Each upper level has six rooms.
  Use the west switchback stairs or select a lift destination with the in-cab floor selector.
  Elevator movement, landing interlocks and door obstructions are synchronized in co-op.
- Real masonry apertures, glazed windows, swing doors, upper-room furnishings, and floor-aware pickups.
- Restore generator power, then interact with the CCTV console inside the Security Office.
  Q/E cycle feeds, R exits; the mobile/desktop camera selector shows all covered rooms.
- Collect the recon drone in the Computer Lab. R deploys/recalls; WASD/touch stick flies, Space/Q ascends, Ctrl/C/E descends,
  Shift boosts, F toggles the drone light, and mouse/drag look (or I/J/K/L) steers.
  Touch flight mode has its own joystick, up/down buttons, boost and drag-look.
  A clear launch point is selected automatically; the drone can slide along solid geometry
  and provides compact flight telemetry while normal player panels are hidden.
  Flight has no programmed range or altitude ceiling. Climb outdoors to clear roofs and boost to gain height quickly.
  Survival and co-op keep the 95-second charge. Practice and Free Explore have unlimited flight time.
  Batteries recharge the drone. Your character remains vulnerable during inspection.
- Collect the motion scanner in EE Lab; G reports detected motion within 28m, with a 12s cooldown.
- Warden uses an original articulated procedural rig with an actual stride and chase animation.
  Two hunters patrol the ground and one patrols each upper hall. Dodge during the windup and move away during recovery. Recon views and drone flight are local
  to the operator; teammate/monster positions in the feeds are from the real co-op simulation.

Run the automated building geometry, lift state machine, camera coverage, tool ownership and
Warden joint animation checks with `npm test`. A full visual playthrough on a GPU-equipped
browser is still needed before production release.

### Mobile performance and recon update

Phones default to Performance (Low) graphics and WebGL, with independent render resolution rather than native device-pixel-ratio rendering. Existing phone graphics settings migrate once to Performance + Adaptive Quality; players can change them again in Settings. Static walls, slabs and stair details are batched spatially; collisions, moving elevator components and doors remain separate. Performance mode reduces visual effects and uses lighter architecture materials and brighter ambient illumination. When sustained frame drops occur, Adaptive Quality enters an emergency render tier and lowers resolution further; a manual preset change resets that tier. The actual FPS depends on the phone and browser.

The landscape HUD uses compact corner vitals and collapsible objectives; the offline banner is an icon in live gameplay. Drone flight has its own camera HUD and touch controls (joystick, arrows for altitude, boost, drag to look, light, recall).

## Campus audio

Survival and new co-op sessions open with a short security alarm and a 13-second excerpt of the recorded school announcement. Pause to skip the announcement. Practice and Free Explore omit both. The master volume controls these effects. The campus clips are precached for offline play.

The recordings in public/assets/campus are trimmed mono edits of these supplied files.

- Alarm — freesound_community-security-alarm-80493.mp3
- PA announcement — audio from 20261224-0404-56.9885307.mp4
- Drone launch and rotor loop — klemenflerin-drone-fly-397287.mp3
- Elevator chime — frigginmouse-ding-dong-new-267803.mp3
- Three walking samples — freesound_community-concrete-footsteps-6752.mp3
- Directional growl — dragon-studio-creepy-monster-growling-472378.mp3
