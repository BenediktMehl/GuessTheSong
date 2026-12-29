# Frontend

[Einrichtung, Spielablauf und Deployment](../README.md)

- `src/game/model.ts` definiert die Spielregeln. Nur der Host führt sie aus.
- `src/game/network.ts` verwaltet PeerJS, Verbindungsüberwachung und Wiederbeitritte. Spieler senden nur eigene Aktionen. Jeder bestätigte Zustandswechsel verteilt den vollständigen Spielstand ohne private Platzschlüssel.
- `src/game/storage.ts` speichert Tisch und Platz lokal.
- `src/main.tsx` rendert die mobilen Ansichten. Hash-URLs funktionieren ohne Server-Routing.
- `src/Music.tsx` enthält die optionale Spotify-Connect-Steuerung.
