# SuperEvolutionGame — Zellphase

Eigenständiges Browser-Evolutionsspiel: Du bist eine Urzelle im Urmeer.
Friss, wachse, sammle DNA, mutiere deinen Körper — und finde einen Partner,
um die nächste Generation zu starten. Inspiriert von der Zellphase klassischer
Evolutions-Spiele, komplett eigenständig (keine kopierten Assets oder Namen).

## ▶ Spielen
https://andrew2k-maker.github.io/SuperEvolutionGame/

## Steuerung
- **Unsichtbarer Analogstick überall:** Irgendwo drücken — dort entsteht die
  Stick-Mitte. Ziehen = Richtung und Tempo, weit ziehen = Schub.
- **Angriff automatisch:** Mit Tempo in Beute oder Räuber rammen.
  Zähne, Krallen und Stacheln verstärken jeden Treffer.
- WASD/Pfeile gehen auch, `E` öffnet den Evolutions-Editor.

## Inhalt
- Obere Statusleiste: Gesundheit, Energie, Wachstum, DNA, Generation,
  Population, Ziel, Evolutions-Zeitstrahl
- Ernährungswahl: Pflanzen-/Alles-/Fleischfresser
- Pflanzen- und Fleischfutter, fliehende Beutezellen, beißende Räuber,
  Tiefen-Gigant (Bossräuber), goldene Nährstoffkugel, Fress-Combo, Strömungen
- 7 sichtbare Mutationen: Geißel, Kiefer, Krallen, Stacheln,
  Schutzmembran, Augen & Sensoren, Filtermund
- Radar, Sound (WebAudio), Fortschritt wird lokal gespeichert

## Dateien
| Datei | Inhalt |
|---|---|
| `index.html` | HUD, Start-/Ernährungswahl, Evolutions-Editor, Radar |
| `src/game.ts` | Spiellogik + PlayCanvas-3D-Szene |
| `src/style.css` | HUD-/UI-Design, Tiefenverlauf, Analogstick-Anzeige |

## Lokal starten / prüfen
```bash
npm install
npm run dev
npm run typecheck
npm run build
```
Push auf `main` veröffentlicht automatisch per GitHub Pages.

## Für andere KIs (z. B. Manus)
Siehe [AGENTS.md](AGENTS.md) — Spielregeln, die nicht ohne Andrews Go
geändert werden, plus Arbeitsweise.
