# GuessTheSong

[Spiel öffnen](https://benediktmehl.github.io/GuessTheSong/)

1. Auf einem Gerät **Tisch eröffnen**. Dieses Gerät ist die Spielleitung. Den Tab offen und möglichst im Vordergrund lassen.
2. Alle anderen scannen den QR-Code oder geben auf der Startseite den achtstelligen Tischcode ein. Über das Zahnrad oben links können alle am Tisch unter **Mitspieler einladen** den QR-Code anzeigen und den Einladungslink kopieren.
3. Musik am Tisch abspielen und **Spiel starten** drücken. Wer den Song erkennt, buzzert und rät laut. Die Reihenfolge bestimmt der Eingang beim Host. Auch während einer Antwort darf man buzzern. Der Ton bestätigt sofort den Tastendruck auf deinem Gerät. Deinen Platz siehst du, sobald der Host die Reihenfolge bestätigt hat.
4. Der Host bewertet die Antwort. Richtig gibt einen Punkt. Die erste teilrichtige Antwort gibt einen halben Punkt, wenn niemand die volle Lösung findet. **Runde auflösen** beendet die Runde vorzeitig. Nach der Auflösung sehen alle den Songtitel und die Interpreten, sobald Spotify den Song bestätigt hat oder der Host ihn über **Song manuell auflösen** eingetragen hat.
5. Im Zahnradmenü kann der Host ein Punkteziel in halben Schritten festlegen. Sobald jemand das Ziel erreicht oder übertrifft, endet das Spiel. Ein leeres Feld deaktiviert das Ziel. **Spiel beenden** zeigt jederzeit den Endstand mit einem Siegertreppchen für die ersten drei Plätze. Bei Gleichstand teilen sich die Spieler eine Stufe. **Neues Spiel** setzt die Punkte auf null und behält Plätze und Ziel bei.

Tippe oben links auf das Zahnrad, um deinen Namen oder dein Tier zu ändern oder einen Buzzerton anzuhören und auszuwählen. Die Tonwahl bleibt auf deinem Gerät gespeichert. Deine Punkte und dein Platz in der Warteschlange bleiben erhalten.

## Verbindungsabbrüche

- Im selben Browserprofil den QR-Code erneut scannen oder auf der Startseite zum Tisch zurückkehren. Ein zufälliger Schlüssel identifiziert den Platz. Ein zweiter Tab übernimmt ihn. Bei gelöschten Browserdaten, anderen Browsern und privaten Fenstern ist eine Zuordnung nicht garantiert.
- Nach Verbindungsverlust bleibt der Platz in der Warteschlange acht Sekunden ab Erkennung reserviert. Bei einer stillen Unterbrechung kann die Erkennung rund 12 Sekunden zusätzlich dauern. Punkte bleiben erhalten.
- Der Host speichert Spielstand und Plätze lokal. Nach einem Neustart im selben Browser **Tisch … fortsetzen** wählen. Während der Host fehlt, pausiert die Partie. Es gibt keine automatische Übergabe an ein anderes Gerät.
- WebRTC verbindet jedes Gerät mit dem Host. Für den Verbindungsaufbau verwendet PeerJS seinen öffentlichen Signaldienst und STUN, gegebenenfalls ein TURN-Relay. Es gibt keinen eigenen Spielserver. Internetzugang ist erforderlich. Bei restriktiven Netzwerken dasselbe WLAN ohne Client-Isolation versuchen. Einladungen nur am Tisch teilen.

## Musik

Manuelle Wiedergabe funktioniert ohne Konto. Optional kann der Host Spotify Premium über Spotify Connect steuern. Starte eine Playlist auf dem gewünschten Gerät und wähle in der Lobby **Spotify verbinden**. Sobald das Gerät als verbunden angezeigt wird, kannst du den aktuellen Song abspielen, pausieren und mit dem Regler spulen. **Spiel starten** wechselt direkt zum nächsten Song. Das Spiel steuert das aktive Gerät und zeigt die Lösung während des Ratens nur dem Host. Bei einem Fehler lässt sich manuell weiterspielen.

Die Host-Ansicht zeigt den von Spotify bestätigten Titel und das aktive Gerät. Mit dem Regler lässt sich der Song vor- und zurückspulen. Nach der Auflösung startet **Letzten Song wiederholen** denselben Titel erneut, ohne das Ergebnis zu ändern. Falls Spotify inzwischen weitergesprungen ist, braucht die Wiederholung eine Playlist oder ein Album als Kontext. Bei einem unbestätigten Titelwechsel prüft der Host den Zustand erneut und überspringt keinen zweiten Song auf Verdacht.

Für OAuth mit PKCE die öffentliche Client-ID als `SPOTIFY_CLIENT_ID` in der im Projektstamm gespeicherten `.env.local` oder in der GitHub-Umgebung `Production` hinterlegen. Niemals ein Client-Secret ins Frontend einbauen. Als Redirect-URI exakt die jeweilige Startseite einschließlich des abschließenden Schrägstrichs registrieren.

- Lokal `http://127.0.0.1:5173/`
- Pages `https://benediktmehl.github.io/GuessTheSong/`

## Entwicklung

Node.js 22.12+ und npm verwenden.

```sh
npm ci
npm ci --prefix frontend
npm run dev --prefix frontend
```

Der lokale QR-Code verweist auf den aufgerufenen Ursprung. Eine Loopback-Adresse funktioniert nur auf demselben Gerät. Für mehrere Geräte die HTTPS-Seite verwenden.

```sh
npm run check --prefix frontend
npm test --prefix frontend -- --run
npx playwright install --with-deps chromium firefox webkit
npm run test:e2e
PAGES_BASE=/GuessTheSong/ npm run build --prefix frontend
```

GitHub Pages verwendet **GitHub Actions** als Quelle. Der Workflow in `.github/workflows/e2e-tests.yml` testet Pull Requests und veröffentlicht nach erfolgreichen Tests auf main einen frischen Build mit öffentlichem Signaldienst. Die bisherigen JSON-Dateien aus docs bleiben im Pages-Artefakt. Das alte Verzeichnis backend ist historisch und für Betrieb, Build und Tests des Spiels überflüssig.
