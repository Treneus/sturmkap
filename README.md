# Sturmkap

Ein Parkour-Spiel in einer futuristischen Großstadt, für Android und den Browser. Das Netz der Stadt ist ausgefallen: Klettere über Gassen, Dächer, Brücken und Kräne zu den sechs Sendern und starte sie neu.

![Sturmkap auf Android](bilder/spiel.jpg)

- Wandlauf, Wandsprung, Klettern und Schwingen am Seil
- 667 Hochhäuser, die innen begehbar sind, verbunden durch 172 Brücken
- Passanten, Autos zum Mitnehmen und Container mit zufälligen Gegenständen

## Auf Android installieren

1. Unter [Releases](../../releases/latest) die Datei `Sturmkap.apk` herunterladen.
2. Datei antippen und die Installation aus dieser Quelle erlauben.

Nötig sind Android 8 oder neuer und OpenGL ES 3. Die App läuft ohne Internet und verlangt keine Berechtigungen. Getestet ist sie bisher nur auf einem virtuellen Handy mit Android 14.

## Bedienung

| Geste oder Knopf | Wirkung |
| --- | --- |
| Links ziehen | Laufen, weit ziehen zum Rennen |
| Rechts ziehen | Umsehen |
| Sprung | Springen, an der Wand abstoßen |
| Seil | Halten zum Schwingen |
| Zug | Zum Ziel in der Bildmitte ziehen |
| Ansicht | Figur von hinten sehen |
| Zurück-Taste | Pause |

## Im Browser starten

```bash
python3 -m http.server 8000
```

Dann `http://localhost:8000` öffnen. Im Browser werden three.js und die Schriften aus dem Internet geladen.

## App selbst bauen (Linux)

Nötig sind Java 17 oder neuer, Python 3, curl, zip und unzip. Das erste Skript lädt Googles Android-Werkzeuge; damit nimmst du die [Android-SDK-Lizenz](https://developer.android.com/studio/terms) an.

```bash
./android/werkzeuge.sh
```

```bash
./android/bauen.sh
```

Beim ersten Bau entsteht ein eigener Signaturschlüssel in `android/`. Er gehört nicht ins Repo. Eine selbst gebaute App lässt sich nicht über die Version aus den Releases installieren, weil der Schlüssel ein anderer ist.

## Lizenz

Sturmkap steht unter der [MIT-Lizenz](LICENSE). Für die fremden Bestandteile gelten deren eigene Lizenzen:

- [three.js](https://threejs.org) 0.170.0, MIT-Lizenz
- Schriften Alegreya Sans und Alegreya SC, SIL Open Font License 1.1 (Texte in `android/schriften/`)
