# Sesame Games

Touchscreen launcher for 28 PBS Kids Sesame Street games, built for our Surface Studio.

Website: https://jelizarovas.github.io/kids-games/

## Controls

- Tap a card to play. The gallery shows the original artwork without card borders, padding, or gaps, with up to five columns on wide screens.
- Hold a card for 1.5 seconds, then release to open its options. Choose Hide game. There is no Play again section.
- Open Hidden games in the top-right three-dot menu to restore hidden games.
- Click the plain fullscreen icon beside the menu to enter or leave fullscreen.
- The three-dot menu also contains Install Windows and Smooth Stage. Click outside the menu or press Escape to close it.
- The launcher, dropdown, and parent dialogs use a dark theme.
- In a local game, the top-center back control takes a 2-second hold. Release to confirm. A short tap does nothing.
- Move your finger or release early to cancel a hold. Keyboard users can focus a control and hold Shift + Enter or Shift + Space, then release. Ordinary Enter still launches a game card.

Hidden games and the Smooth Stage setting are saved in this browser. Other devices and the local and GitHub Pages versions have their own settings. Clearing site data resets them.

## GitHub Pages and local play

The gallery, hiding/restoring games, installation, and the launcher fullscreen toggle work on GitHub Pages. The build uses `/kids-games/` for assets, the manifest, and the service worker.

PBS currently sends a `frame-ancestors` policy that allows `http://localhost:3000` and `http://localhost:8080` but excludes GitHub Pages. All 28 game URLs were checked on November 27, 2026. On GitHub Pages, tapping a game opens a separate PBS tab. The launcher's hold controls and fullscreen setting cannot control that tab. Return using the browser's tab controls. An embedded game with our top-center controls requires an allowed local origin.

In local play, Smooth Stage reduces the iframe's logical viewport and scales it to fit the display. Toggle it in the top-right three-dot menu. Its effect on performance depends on the game and display settings.

The installed launcher caches its visited assets for offline use. PBS games still need internet. Service workers are enabled only in production builds. Fullscreen requires browser support, and Escape or browser controls can still exit it. For restrictions on Windows gestures, use Windows Assigned Access or Edge kiosk mode.

## Development

```sh
npm install
npm run dev
```

Open http://localhost:3000/kids-games/. Port 3000 is pinned because PBS allows that origin. Using a LAN IP instead will open games in separate tabs.

## Build and deploy

```sh
npm run lint
npm run build
npm run preview
```

To publish the built site to the existing GitHub Pages branch:

```sh
npm run deploy
```

## Credits

Personal family project. Game content belongs to PBS Kids and Sesame Workshop.
