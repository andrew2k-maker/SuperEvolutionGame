# Arbeitsregeln für KI-Agenten — SuperEvolutionGame

## Produktziel
Eigenständiges Browser-Evolutionsspiel (Zellphase): Urzelle im Urmeer,
fressen, wachsen, DNA sammeln, mutieren, Partner finden, nächste Generation.
Nur Genre-Inspiration, keine kopierten Assets, Namen oder Grafiken.

## Feste Spielregeln (nicht ohne Andrews Go ändern)
- **Lenkung:** unsichtbarer Analogstick überall — Druckpunkt wird Stick-Mitte,
  Ziehen = Richtung/Tempo, weit ziehen = Schub. Kein fester Joystick,
  keine Biss-/Aktions-Buttons. WASD/Pfeile zusätzlich erlaubt.
- **Angriff automatisch** durch Rammen mit Tempo; Zähne (Kiefer), Krallen
  und Stacheln verstärken den Rammtreffer.
- **Obere Statusleiste:** Gesundheit, Energie, Wachstum, DNA, Generation,
  Population, Ziel, Evolutions-Zeitstrahl.
- Ernährungswahl am Start, Partner bei 100 % Wachstum, Evolutions-Editor
  mit sichtbar wachsenden Körperteilen.
- Fortschritt in `localStorage` (`superevolutiongame-v2`) — Schlüssel nicht
  ändern, sonst verlieren Spieler ihren Stand.

## Technik
- PlayCanvas + TypeScript (strict, kein `any` ohne Begründung) + Vite.
- Dateien: `index.html`, `src/game.ts`, `src/style.css`.
- Vor Abschluss `npm run typecheck` und `npm run build` ausführen.
- Push auf `main` = automatisch live per GitHub Pages.
- Keine Kosten, keine kostenpflichtigen Dienste, nur Free-Tier.

## Zusammenarbeit mehrerer KIs
- Vor Änderungen aktuellen `main`-Stand ziehen (Muse, Manus u. a. arbeiten hier).
- Kleine, gezielte Änderungen statt Komplett-Neubau; Aussehen und Ablauf
  des Bestehenden nicht ungefragt verändern.
