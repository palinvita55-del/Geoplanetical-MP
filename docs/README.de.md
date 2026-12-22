# Geoplanetical MULTIPLAYER

[Русский](../README.md) · [English](README.en.md) · [简体中文](README.zh-CN.md) · **Deutsch** · [Français](README.fr.md) · [Español](README.es.md)

**[Für Windows x64 herunterladen](https://github.com/palinvita55-del/Geoplanetical-MP/releases/download/v1.0.0-rc.10/Geoplanetical-Coop-1.0.0-rc.10-win64.zip)** · [Zum Release](https://github.com/palinvita55-del/Geoplanetical-MP/releases/tag/v1.0.0-rc.10) · [Alle 9 Screenshots herunterladen](https://github.com/palinvita55-del/Geoplanetical-MP/releases/download/v1.0.0-rc.10/Geoplanetical-MULTIPLAYER-1.0.0-rc.10-screenshots.zip)

Regiert gemeinsam ein Land, führt unterschiedliche Staaten oder verfolgt die Kampagne auf dem Globus. Im selben Land könnt ihr euch die Führung der Regierungspartei teilen oder verschiedenen Parteien beitreten und in geschlossenen Kanälen verhandeln.

| Mod-Version | Spielversion | Plätze | Verbindung |
| --- | --- | --- | --- |
| **1.0.0-rc.10** · Vorabversion | Geoplanetical **1.2.8** · Steam-Build 27533061 | 2–8 einschließlich Host und Zuschauern | LAN, Radmin VPN |

[Installation](#installation) · [Sprache](#sprache-von-oberfläche-und-konsole) · [Updates](#updates) · [Erste Partie](#erste-partie) · [Funktionen](#funktionen) · [Spielstände](#spielstände) · [Hilfe](#hilfe)

![Zwei Spieler haben Russland gewählt. Einer spielt die Regierung, der andere die Kommunistische Partei](screenshots/coop.png)

*Ein Land, zwei Parteien. Um gemeinsam eine Partei zu spielen, wählt unter **Land** und **Rolle und Partei** jeweils dieselben Einträge.*

*Die Screenshots zeigen die russische Oberfläche von rc.7. Seit rc.9 richtet sich der Kalender immer nach dem langsamsten Spieler. Der separate Schalter dafür ist entfallen.*

## Neu in rc.10

- Der Host sendet jedem Spieler die Daten für den neuen Tag, sobald die Berechnung abgeschlossen ist. Das Spiel bestätigt den Tag nach Übernahme der Daten, auch während es eine persönliche Kopie des Spielstands empfängt.
- Die Klimadaten behalten ihre volle Genauigkeit. Der Host speichert den letzten Kartenstand für jede Verbindung, überspringt unveränderte Felder und überträgt nach Möglichkeit nur geänderte Zeilen.
- Die Mod teilt große Nachrichten in Blöcke von 16 KiB und passt die Menge der unterwegs befindlichen Daten an die Empfangsbestätigungen an. Spielaktualisierungen haben Vorrang vor Hintergrundkopien. Kurze Verbindungstests werden vorgezogen.
- Unter **Verbindung** sieht der Host die Warteschlange, die Datenmenge auf dem Übertragungsweg und die Größe des Übertragungsfensters. Wie schnell der Kalender voranschreitet, hängt auch von der Berechnungszeit und der Verarbeitung bei den einzelnen Spielern ab.

**Aktualisiert alle Clients und den dedizierten Server auf rc.10.** Das Protokoll hat sich geändert. Für rc.8 und rc.9 empfiehlt sich ein [manuelles Update](#updates).

[Änderungsliste](https://github.com/palinvita55-del/Geoplanetical-MP/releases/download/v1.0.0-rc.10/Geoplanetical-Coop-1.0.0-rc.10-Changes.md) · [Ergebnisse der Netzwerktests](https://github.com/palinvita55-del/Geoplanetical-MP/releases/download/v1.0.0-rc.10/Geoplanetical-MP-rc.10-results.md)

## Installation

1. Installiere Geoplanetical **1.2.8** auf jedem PC. Vergleicht die Buildnummer des Spiels, die Mod-Version und die Liste der aktiven Mods.
2. Öffne [Releases → v1.0.0-rc.10](https://github.com/palinvita55-del/Geoplanetical-MP/releases/tag/v1.0.0-rc.10), klappe **Assets** auf und lade **`Geoplanetical-Coop-1.0.0-rc.10-win64.zip`** herunter. Das Paket enthält den Launcher und die Laufzeitumgebung. **Source code** und **source.zip** sind für die Entwicklung gedacht.
3. Schließe das Spiel. Entpacke die **gesamte ZIP-Datei** in einen eigenen Ordner, etwa `C:\Games\Geoplanetical MULTIPLAYER`. Die Ordner `web`, `mod` und `runtime` müssen neben der EXE liegen.
4. Starte **`Geoplanetical-Coop.exe`**. Wähle im Hauptmenü **Mehrspieler** (in rc.10 etwa **Мультиплеер** oder **Multiplayer**). Lass das Fenster des Launchers bis zum Beenden des Spiels geöffnet.

Zum Spielen genügt der Inhalt des ZIP-Archivs. Rust und Node.js musst du dafür nicht installieren. Da das normale Mod-Menü keinen Netzwerkzugriff gewährt, startet der Launcher das installierte Spiel und lädt die Netzwerkkomponente in den Arbeitsspeicher. Er kopiert das Spiel nicht und lässt die Steam-Dateien unverändert. Unter **Mods** kannst du **Geoplanetical MULTIPLAYER** ein- und ausschalten. Starte das Spiel für Netzwerksitzungen über den Launcher.

> Die Mod hieß früher Geoplanetical Coop. Der Dateiname `Geoplanetical-Coop.exe` und die Mod-ID bleiben erhalten, damit du dein Profil, die Fensteranordnung und das Kampagnenarchiv weiterverwenden kannst.

<details>
<summary>Aus der Steam-Bibliothek starten oder den Spielpfad angeben</summary>

Klicke im Explorer mit der rechten Maustaste auf die EXE und wähle **Als Pfad kopieren**. Teste zuerst den direkten Start und schließe das Spiel wieder. Wenn das Feld **Eigenschaften → Allgemein → Startoptionen** in Steam leer ist, trage die folgende Zeile mit deinem eigenen Pfad ein.

```text
"C:\Games\Geoplanetical MULTIPLAYER\Geoplanetical-Coop.exe" --steam-launch %command%
```

Falls bereits Startoptionen eingetragen sind, behalte sie bei und starte die EXE direkt. Für den normalen Start entfernst du nur die hinzugefügte Zeile.

Findet der Launcher das Spiel nicht, öffne PowerShell im Mod-Ordner und gib das tatsächliche Installationsverzeichnis von Geoplanetical an.

```powershell
.\Geoplanetical-Coop.exe --game "D:\Games\Geoplanetical"
```

</details>

## Sprache von Oberfläche und Konsole

**Im fertigen Paket von rc.10** öffnest du **Мультиплеер → ⚙** und wählst **Русский**, **English**, **Français** oder **Язык игры / Auto**. Starte das Spiel danach neu. Einige Beschriftungen bleiben auf Russisch. **Für die deutsche Oberfläche brauchst du einen Build aus dem Quellcode.** Auf Englisch erstellst du in rc.10 unter **Multiplayer → Host → Open room** einen Raum und trittst über **Multiplayer → Join** bei.

**In einem Build aus diesem Branch** öffnest du **Mehrspieler → ⚙ → Sprache**. Zur Auswahl stehen **Русский**, **English**, **Deutsch** und **简体中文** (vereinfachtes Chinesisch). Du kannst auch automatisch der Spielsprache folgen oder die teilweise französische Übersetzung nutzen.

Jeder Teilnehmer kann die Sprache sofort wechseln, ohne den Raum zu verlassen. Spielernamen, Servernamen und Chatnachrichten bleiben unverändert. Neue Meldungen des Launchers erscheinen ebenfalls in der gewählten Sprache. Diagnosen des Spiels, von Windows oder von Drittbibliotheken können in ihrer ursprünglichen Sprache bleiben.

Der Launcher speichert die Einstellung unter `%LOCALAPPDATA%\Geoplanetical Coop\language.txt`. Für einen einzelnen Start legst du mit `--lang ru`, `--lang en`, `--lang de` oder `--lang zh` die Sprache ab der ersten Konsolenmeldung fest. So prüfst du die Kompatibilität in PowerShell auf Deutsch.

```powershell
.\Geoplanetical-Coop.exe --lang de --compatibility
```

## Updates

**Aktualisiere das fertige Paket von rc.10 und frühere Versionen manuell.** Ältere Launcher melden unter Umständen einen GitHub-Zugriffsfehler oder HTTP 301. Der Download ist ohne Anmeldung möglich.

1. Sichere die Kampagne und schließe das Spiel. Einigt euch in der Gruppe auf dieselbe Mod-Version.
2. Öffne die [Release-Übersicht](https://github.com/palinvita55-del/Geoplanetical-MP/releases) und lade das **win64.zip**-Archiv für deine Spielversion herunter.
3. Entpacke das Archiv in einen eigenen Ordner und starte dort `Geoplanetical-Coop.exe`. Passe bei Bedarf Verknüpfungen und Steam-Startoptionen an. Behalte den alten Ordner, bis du die Kampagne überprüft hast.

Beim ersten Start aktualisiert der Launcher die Standardbeschreibung der Mod im Profil. Falls der frühere Launcher beim Zurückwechseln seine alte `mod.json` verlangt, schließe das Spiel und sichere die aktuelle Datei separat. Kopiere anschließend die Originaldatei aus dem Ordner `mod` der früheren Version nach `%APPDATA%\Geoplanetical\mods\geoplanetical-coop`.

**Builds aus `main`** können öffentliche Releases ohne GitHub-Anmeldung und ohne Zugriff auf gespeicherte Git-Anmeldedaten abfragen.

1. Öffne im Hauptmenü **Mehrspieler → ⚙ → Updates**.
2. Wähle für **rc**-Versionen **Stabil und Vorschau**. Der Kanal **Stabil** überspringt Vorabversionen.
3. Klicke auf **Prüfen**. Ist ein Update verfügbar, verlasse den Raum, kehre zum Hauptmenü zurück, wähle **Aktualisieren und neu starten** und bestätige mit **Installieren**.
4. Prüfe nach dem Neustart die Version im Titel des Fensters **Netzwerkspiel**.

![Update-Einstellungen mit dem Kanal für stabile und Vorabversionen und aktivierter Prüfung beim Start](screenshots/updates.png)

**Beim Start auf GitHub prüfen** aktiviert die Suche im Hintergrund. Die Installation bestätigst du selbst. Für Offline-Partien kannst du die Prüfung abschalten. Ein Kanalwechsel allein stellt keine frühere Version wieder her.

Bei geschlossenem Spiel startet `Обновить.cmd` im Ordner des `main`-Builds die Aktualisierung über den gewählten Kanal. Für Vorabversionen kannst du in PowerShell auch `.\Geoplanetical-Coop.exe --update --preview` ausführen.

Hat der Launcher die vorige Version aufbewahrt, schließe das Spiel und starte `Откатить.cmd`, um sie wiederherzustellen. Die Spielversion in Steam bleibt gleich.

Starte nach dem Update die EXE aus dem Hauptordner und behalte die Unterordner `versions` bei. Passe den Steam-Pfad an, wenn du die Installation verschiebst. Speichere beim ersten Mal in einem neuen Slot. Für die Rückkehr zu rc.5 brauchst du Geoplanetical 1.2.7.

## Erste Partie

### Als Host

1. Wähle **Mehrspieler → Erstellen**. Gib deinen Namen, den Servernamen und die Anzahl der Plätze ein.
2. Unter **Netzwerk des Hosts** wählst du im lokalen Netz Ethernet oder WLAN. Verwendet die Gruppe Radmin VPN, wähle den entsprechenden Adapter. Auf Wunsch kannst du ein Passwort festlegen.
3. Klicke auf **Sitzung öffnen → Einladung kopieren**. Schicke deinen Freunden die Einladung im Format `GC5-…` oder übermittle Adresse und Sitzungscode einzeln. Sende das Passwort getrennt.

<details>
<summary>Fenster zum Erstellen eines Raums anzeigen</summary>

![Formular mit Name, Netzwerk, Plätzen und Passwort](screenshots/connect.png)

Der Screenshot verwendet `127.0.0.1` für einen Test auf einem einzelnen PC. Für eine Partie auf mehreren Rechnern wähle einen Adapter, den deine Gäste erreichen können.

</details>

### Als Gast

1. Wähle **Mehrspieler → Beitreten**, gib deinen Namen ein und füge die Einladung in das Feld darunter ein.
2. Gib gegebenenfalls das Passwort ein und klicke auf **Verbinden**.
3. Wähle in der Lobby Land und Partei. Gib für die Suche einen Ländernamen ein und drücke die **Eingabetaste**. Die Regierungspartei ist vorausgewählt. Zum Zuschauen aktiviere **Zuschauer · ohne Land und Partei**. Klicke auf **Bereit**. Bestätige nach einem Rollenwechsel erneut.

**Eine LAN-Partie funktioniert ohne Internet**, sofern sich das Spiel offline starten lässt. Damit Gäste den Raum ohne Einladung finden, aktiviert der Host vor dem Erstellen **Im gewählten Netzwerk anzeigen**. Gäste wählen **Beitreten → Lokales Netzwerk → Räume suchen**. Standardmäßig ist der Raum verborgen. Einem sichtbaren Raum ohne Passwort kann jeder im gewählten Netzwerk beitreten. Dein Spielername wird lokal gespeichert.

<details>
<summary>LAN und Steam P2P einrichten</summary>

Verbindet euch für LAN mit demselben Router oder Kabelnetz. Prüft vorher, ob Geoplanetical auf jedem PC im Offlinemodus von Steam startet. Erlaube in Windows eingehende Verbindungen nur in einem vertrauenswürdigen privaten Netzwerk. Das Spiel nutzt TCP 41941 über `Geoplanetical-Coop.exe`, die Raumsuche UDP 41942 über `runtime\node.exe`. Scheitert die Suche über LAN oder VPN, nutze eine Einladung. Im LAN ist keine Portweiterleitung am Router nötig.

Für den experimentellen Modus **Steam P2P** muss Steam bei beiden Teilnehmern online laufen. Der Host wählt den Modus und gibt die SteamID64 der Gäste durch Kommas getrennt ein. Der Gast trägt die erhaltene Adresse `steam:ID` und den Sitzungscode ein. Bei einer direkten Verbindung kann der andere Teilnehmer deine Netzwerkadresse sehen. Verbindungen zwischen verschiedenen Konten sind noch ungetestet. Bei Problemen nutze LAN oder Radmin VPN.

</details>

Wenn alle bereit sind, klickt der Host auf **Spiel starten**. Wartet auf **Im Spiel** und **Schaut zu**, bevor ihr die Pause aufhebt. Der Host lädt die Kampagne und legt das Tempo fest. Gäste können später dazukommen. Verwendet ein Spielfenster pro PC.

### Gemeinsame Zeit und Pause

**Leertaste oder Pausentaste** halten das Spiel für alle an. Jeder Spieler, der ein Land steuert, kann mit dem zuletzt vom Host gewählten Tempo fortfahren. Ohne vorherige Auswahl startet das Spiel auf Stufe eins. Eine automatische Pause beim Öffnen eines Fensters betrifft nur den jeweiligen Gast. Zuschauer pausieren nur ihre eigene Ansicht.

**An jedem Spieltag** wartet der Host darauf, dass alle Spieler das aktuelle Datum übernommen haben. Eine langsame Verbindung bremst den Kalender für die ganze Gruppe. Während der Übertragung können die Anzeigen kurz um einen Tag abweichen. Erst nach allen Bestätigungen beginnt der nächste Tag. Wartezeit wird später nicht nachgeholt. Bewege den Mauszeiger über **Mehrspieler**, um zu sehen, auf wen das Spiel wartet. Zuschauer und Personen ohne Spielerplatz in der Lobby beeinflussen das Tempo nicht.

Zum Länderwechsel kehre ins Hauptmenü zurück, wähle Land und Partei neu und bestätige deine Bereitschaft. Mit **Lobby verlassen** trittst du aus. Der Host beendet die Sitzung mit **Sitzung schließen**. Das × neben einem getrennten Teilnehmer gibt dessen Platz frei.

![Beide Spieler haben unterschiedliche Länder gewählt und sind bereit für den Start](screenshots/lobby.png)

## Funktionen

<details>
<summary>Übersicht der Registerkarten</summary>

| Registerkarte | Möglichkeiten |
| --- | --- |
| Raum | Regeln, Zugang, Platzreservierungen und Vorlagen festlegen |
| Team | Rechte verteilen, Führung abgeben, Entscheidungen und Aufgaben abstimmen |
| Verhandlungen | Gruppe erstellen, Vermittler einladen und Vereinbarungen unterzeichnen |
| Karte | Markierungen setzen, Koordinaten senden, Lesezeichen speichern und Kamera teilen |
| Archiv | Kampagne fortsetzen, Kopie exportieren oder Host wechseln |
| Verbindung | Latenz und Auslastung prüfen, Protokoll öffnen und Daten erneut anfordern |
| Welt | Als Zuschauer Länderstatistiken und Ereignisse erkunden |

</details>

### Ein gemeinsames Land oder mehrere Staaten

| Modus | Spielweise |
| --- | --- |
| Gleiches Land und gleiche Partei | Wählt dieselbe Rolle und teilt die Aufgaben auf. Ein Spieler kann Haushalt und Bau übernehmen, der andere Diplomatie und Verteidigung. |
| Gleiches Land, verschiedene Parteien | Wählt dasselbe Land und unterschiedliche Parteien. Nutzt den Landeskanal gemeinsam und die Parteikanäle für interne Absprachen. |
| Verschiedene Länder | Regiert eure eigenen Staaten, stimmt Aktionen ab, schließt Frieden oder führt unabhängige Kriege. |
| Zuschauen | Verfolgt Weltkarte, Kriege und Grenzänderungen ohne eigenes Land oder eigene Partei. |

Wer ein Land zuerst wählt, übernimmt dessen Führung. Unter **Team** verteilt die Landesführung oder der Host Rechte in sechs Bereichen. Ihr könnt die Führung übertragen, eine gemeinsame Aufgabenliste führen und Entscheidungen über Krieg und Frieden abstimmen. Die Befugnisse der Parteien im Spiel gelten weiterhin. Auch der Host kann die Opposition spielen.

Bei gemeinsamer Führung erteilt jeder Spieler Befehle im Rahmen seiner Rechte. Der Host verarbeitet sie nacheinander. Ändern zwei Personen dieselbe Einstellung, gilt der zuletzt akzeptierte Wert. Die Ämterverteilung bleibt euch überlassen.

<details>
<summary>Rechteverteilung anzeigen</summary>

![Teamrechte für Wirtschaft, Verteidigung, Diplomatie, Partei, Bau und innere Angelegenheiten](screenshots/team.png)

</details>

### Chat und Verhandlungen

Der Chat ist in der Lobby und auf der Karte verfügbar. Schreibe eine Nachricht und drücke die **Eingabetaste** oder klicke auf **Senden**. Mit **×** oder **Esc** minimierst du das Fenster. Die Schaltfläche zeigt die Zahl ungelesener Nachrichten. Der Host hält die letzten 80 öffentlichen Nachrichten mit jeweils bis zu 320 Zeichen im Arbeitsspeicher. Auch neu beigetretene Teilnehmer können sie lesen.

- Wechsle zwischen öffentlichem Chat, Landes- und Parteikanälen, Direktnachrichten und privaten Gruppen. Du kannst Nachrichten zitieren, Spieler erwähnen und einen Vermittler einladen. Der Host kann wichtige Beiträge anheften.
- Sende einem anderen Land im Friedensfenster ein Angebot. Der Empfänger sieht die Bedingungen und die Antwortfrist. Er kann zustimmen, ablehnen oder ein Gegenangebot machen. Der Absender kann das Angebot bis zur Antwort zurückziehen.
- Zwei Länder können demselben Ziel nacheinander den Krieg erklären. Für unabhängige Fronten erklärt jedes Land über die Diplomatie seinen eigenen Krieg mit eigenen Befehlen, Kriegspunkten und eigenem Friedensvertrag. Eine Provinz kann nur einmal zugesprochen werden. Wer als Verbündeter beitritt, kämpft im selben Krieg.
- Unter **Verhandlungen** könnt ihr zusätzlich eine schriftliche Vereinbarung unterzeichnen. Für ihre Einhaltung seid ihr selbst verantwortlich. Die Friedensbedingungen im Spiel setzt ihr über das normale Friedensfenster um.

![Friedensangebot der Ukraine an Russland mit drei Antwortmöglichkeiten](screenshots/peace.png)

<details>
<summary>Frieden zwischen Spielern und zwei unabhängige Kriege</summary>

1. Spielst du etwa die russische Regierung, öffne den Krieg mit der Ukraine und das reguläre Verhandlungsfenster. Wähle die Bedingungen, prüfe sie und unterzeichne das Angebot. Für einen weißen Frieden entferne alle Forderungen. Während der Prüfung geht der Krieg weiter.
2. Steuert ein Spieler die ukrainische Regierung, erhält er eine Angebotskarte. Eine Antwort der Regierungspartei genügt. Prüft nach der Unterzeichnung die Kriegslisten beider Seiten. Für KI-Länder entscheidet das Spiel.
3. **Gegenangebot machen** öffnet die Verhandlungen. Das erste Angebot bleibt gültig, bis das Gegenangebot abgeschickt wird. Der Absender kann **Angebot zurückziehen** wählen. Ersetzte oder zurückgezogene Angebote lassen sich nicht mehr beantworten. Jede Vertragsfassung wird nur einmal angewendet.
4. Die Antwortfrist beträgt 30 Spieltage einschließlich des Versandtags. Nach einer Ablehnung muss der Absender 30 Tage warten. Die Gegenseite darf sofort eigene Bedingungen anbieten. Verliert die unterzeichnende Partei ihre Befugnisse, beginnt die Verhandlungen von vorn.

Für zwei unabhängige Kriege ist keine besondere Raumeinstellung nötig. Zwischen denselben beiden Staaten kann kein zweiter Krieg eröffnet werden. Sind beide Kriegsplätze bereits belegt, lehnt das Spiel eine weitere Kriegserklärung ab.

Bei den Friedensbedingungen kannst du weder eine von einem Teilnehmer eines anderen Krieges besetzte Provinz beanspruchen noch einem Spieler im Mehrspielermodus seine letzte Provinz nehmen. Prüfe nach dem ersten Frieden die verfügbaren Provinzen erneut. Besteht das Land weiter, kann der zweite Konflikt bis zu einem eigenen Vertrag andauern.

</details>

### Markierungen, Kamera und gemeinsame Pläne

1. Wähle einen Chatkanal. Seine Mitglieder sehen die dorthin gesendeten Markierungen.
2. Lege unter **Karte** Typ, Beschriftung, Farbe und Anzeigedauer fest. Setze mit **Alt + Rechtsklick** eine Markierung auf der Erde. Sie bleibt beim Drehen des Globus an ihren Koordinaten.
3. Wähle für einen Pfeil zwei Punkte. Für eine Linie oder Fläche wähle mehrere Punkte und drücke die **Eingabetaste**. Mit **Esc** verwirfst du den Entwurf.

**Koordinaten in den Chat** sendet die Mitte deiner Ansicht. Mit **Auf Karte zeigen** springen die Empfänger dorthin. Du kannst ein Lesezeichen speichern, die Gruppe zusammenrufen, deinen Mauszeiger zeigen oder anderen erlauben, deiner Kamera zu folgen. Prüfe vor dem Teilen die Empfänger. Ändert sich die Zusammensetzung des Kanals, endet die Freigabe.

<details>
<summary>Kartenwerkzeuge anzeigen</summary>

![Markierung, Farbe, Anzeigedauer, Koordinatenversand und Kamerasteuerung](screenshots/map-tools.png)

</details>

### Zuschauer

Gäste können von Anfang an zuschauen. Dadurch wird die bisherige Auswahl von Land und Partei gelöscht und ausgeblendet. Jeder Zuschauer belegt einen Platz. Der Host bleibt Spieler. Wähle in einer laufenden Kampagne **Zuschauen**. Auf dem Globus siehst du die politische Karte, Bevölkerung, BIP, Kriege und den Verlauf der Grenzen. Zuschauer bewegen die Kamera frei und können chatten. Sie steuern kein Land und können die Partie verlassen, ohne sie anzuhalten.

Drehe den Globus mit der Maus und zoome mit dem Mausrad. Zeige auf ein Gebiet, um Land und Bevölkerung zu sehen. Die Kriegsliste zeigt die beteiligten Seiten. Der Host übermittelt Änderungen an Datum, Grenzen und Kriegen. **Mehrspieler** oder **Esc** öffnet Teilnehmerliste und Chat. Kabinett, Spielbefehle, private Verhandlungen und Speichern stehen Zuschauern nicht zur Verfügung.

Um mitzuspielen, wähle **Zurück zur Lobby**, deaktiviere den Zuschauermodus, wähle Land und Partei und klicke auf **Bereit**.

![Globus im Zuschauermodus ohne zugewiesenes Land](screenshots/world-map.png)

### Verbindung und Fenstersteuerung

Ziehe **Mehrspieler** mit der linken Maustaste oder wähle die Schaltfläche mit **Tab** aus und verschiebe sie mit **Alt + Pfeiltasten**. Das Spiel merkt sich die Position. Ziehe Fenster an der Titelleiste und ändere die Größe an der rechten unteren Ecke. Die Einstellungen für Beitritt, Lobby und Diplomatie werden getrennt gespeichert. In schmalen Fenstern rückt der Chat unter die Spielerliste. Die Deckkraft stellst du unter **⚙** ein.

Bewege den Mauszeiger für Details über die Schaltfläche. Ein grüner Globus steht für eine normale Verbindung, Orange für mindestens 250 ms Verzögerung oder eine ausstehende Tagesbestätigung, Rot für einen Verbindungsabbruch. Gäste sehen ihren Ping zum Host. Der Host sieht den höchsten Gäste-Ping. Der Hinweis nennt den Gast und kennzeichnet Zuschauer. Ohne Gäste verschwindet die Zahl. Unter **Verbindung** findest du Statistiken je Verbindung, das Befehlsprotokoll und **Aktualisierung anfordern**, um die Spieldaten erneut abzurufen.

| Tastenkürzel | Aktion |
| --- | --- |
| **Strg + Umschalt + M** | Mehrspielerfenster öffnen oder minimieren |
| **Strg + Umschalt + H** | Gesamte Mod-Oberfläche aus- oder einblenden |
| **Strg + Umschalt + R** | Fensterpositionen, Größen und Deckkraft zurücksetzen |

<details>
<summary>Verbindungsstatistik anzeigen</summary>

![Verbindung mit Ping, Schwankung, Abbrüchen und Befehlsprotokoll](screenshots/network.png)

</details>

## Spielstände

### Als Gast allein weiterspielen

1. Wähle während der Kampagne **Mehrspieler → Eigene Kopie speichern** oder **Esc → Speichern**. Für ein bestimmtes Datum pausiere vorher mit der **Leertaste**.
2. Gib einem neuen Speicherplatz einen Namen und warte auf die Schreibbestätigung. Nach der Übertragung liegt ein normaler `.gsav`-Spielstand auf deinem PC.
3. Verlasse die Kampagne und die Lobby. Lade den Spielstand im normalen Menü von Geoplanetical 1.2.8. Du kannst ohne Mod und Host im Einzelspielermodus mit deinem Land und deiner Partei ab dem Zeitpunkt der Kopie fortfahren.

Deine Einzelspielerpartie entwickelt sich unabhängig von der gemeinsamen Kampagne. Geschlossene Friedensverträge bleiben bestehen. Offene Angebote verbleiben in der Netzwerkpartie. In deiner Kopie läuft der Krieg weiter und du kannst mit der KI verhandeln. Chat, Einladung und Spielerliste sind in der persönlichen Datei nicht enthalten. Zuschauer können keine eigenen Spielstände anlegen.

<details>
<summary>Unterbrochene Übertragung eines Spielstands fortsetzen</summary>

Der Host berücksichtigt eine bereits laufende Tagesberechnung. Die Geschwindigkeitsstufe bleibt gleich, das Verpacken kann das Spiel aber kurz verzögern. Warte auch bei 100 % auf die Schreibbestätigung.

Lass das Spiel bei einem Verbindungsabbruch geöffnet. Der Host hält die angefangene Übertragung bis zu zwei Minuten vor. Sie setzt am ersten fehlenden Block wieder ein. Danach prüft die Mod den SHA-256-Wert. Unvollständige oder beschädigte Daten gelangen nicht in den Speicherplatz. Fordere nach Ablauf der Frist, nach dem Schließen des Spiels oder nach Sitzungsende erneut eine Kopie an.

</details>

### Gemeinsam weiterspielen

Erstellt einen neuen Raum und verschickt eine neue Einladung. Das weitere Vorgehen hängt vom Spielstand ab.

| Art | Laden | Aufbewahrung |
| --- | --- | --- |
| Kontrollpunkt der Mod | Der Host wählt unter **Archiv** anhand von Datum und Besetzung den Kontrollpunkt und klickt auf **Fortsetzen**. | Die letzten sechs nicht angehefteten Kontrollpunkte je Kampagne und Spielversion. Manuelle Kontrollpunkte werden automatisch angeheftet. |
| Normale `.gsav`-Datei des Hosts | Wartet, bis die Gäste bereit sind, und öffnet das Lademenü des Spiels. **Spielstand laden** in der Lobby führt zum selben Menü. Die Datei legt die Rolle des Hosts fest. Gäste brauchen keine eigene Datei. | Die drei letzten automatischen Kopien je Kampagne. Manuelle Spielstände und ältere Kopien ohne automatische Kennzeichnung bleiben erhalten. |

Der Host kann über das normale Menü speichern. **Mehrspieler → Jetzt sichern** legt einen eigenen Speicherplatz `Coop-D<Tag>-<Nummer>` an. Standardmäßig erfolgt die Sicherung alle 30 Spieltage oder nach 10 Minuten, sofern sich das Datum geändert hat. Alternativ stehen 7 oder 90 Tage sowie **Manuell** zur Auswahl.

<details>
<summary>Alte Kampagnen fortsetzen und Rollen wiederherstellen</summary>

Bewahre vor dem Wechsel von 1.2.7 das Original auf. Der Host kann den alten Kontrollpunkt öffnen und die Kampagne in 1.2.8 fortsetzen.

Bei Spielständen aus 0.5.0 und 0.5.1 sucht die Mod auf dem PC des Hosts den neuesten Eintrag zur Besetzung für Kampagne und Datum. Die Zuordnung erfolgt über lokale Profile, unabhängig vom Chatnamen. Prüfe die vorgeschlagene Rolle und klicke auf **Bereit**. Vor dem Einstieg kannst du die Rolle ändern. Ist die Besetzung unbekannt, wählt die Rollen von Hand. Zuschauer bekommen auch dann kein Land, wenn im alten Eintrag eines stand.

</details>

### Host wechseln

1. Der künftige Host erlaubt im **Archiv** den Empfang von Kopien. Der aktuelle Host bestimmt ihn als Ersatz und klickt auf **Host wechseln**.
2. Wartet auf die Bestätigung und vergleicht die Kurz-ID der Kopie mit der Angabe im Archiv. Verschiedene Kopien können dasselbe Datum tragen.
3. Alle kehren ins Menü zurück. Der neue Host erstellt einen Raum, wählt die bestätigte Kopie im Archiv, dann Land und Partei und verschickt Einladungen. Aktionen nach der letzten übertragenen Kopie können verloren gehen.

Erlaubt bei einer neuen Kampagne, nach Aufgabe der Rolle oder nach einem Neustart des Clients erneut den Empfang von Kopien und bestimmt den Ersatz-Host neu.

Ein `.gcpack`-Export dient der Weitergabe einer Mehrspielerkampagne. Er kann die Besetzung, Profil-IDs und Teile des öffentlichen Chats enthalten. Teile ihn nur mit vertrauenswürdigen Teilnehmern.

## Hilfe

| Problem | Was du prüfen kannst |
| --- | --- |
| GitHub meldet 404 oder der Launcher einen Zugriffsfehler | Lade **win64.zip** manuell unter [Releases](https://github.com/palinvita55-del/Geoplanetical-MP/releases) herunter. Siehe [Updates](#updates). |
| Die Schaltfläche **Mehrspieler** fehlt | Starte die Mod-EXE, prüfe **Mods → Geoplanetical MULTIPLAYER** und starte das Spiel neu. Probiere **Strg + Umschalt + H** und **Strg + Umschalt + R**. |
| Der Gast findet den Raum nicht | Prüft die Adapter und nutzt eine Einladung. Im vertrauenswürdigen privaten Netz verwendet das Spiel TCP 41941 und die Raumsuche UDP 41942. |
| Beitritt nach einem Update abgelehnt | Vergleicht Spiel, Mod und die übrigen aktiven Mods. Starte `Проверить файлы.cmd` und `Проверить игру.cmd`. Prüfe Konflikte mit Skript-Mods. |
| Das Datum bleibt stehen | Zeige auf **Mehrspieler**. Erscheint ein Name, warte auf die Synchronisierung. Das Spiel läuft danach automatisch weiter. Bei einer Pause drücke die **Leertaste**. |
| Ein Gast verliert die Verbindung | Lass das Spiel für die Wiederverbindung offen. Nach einem Neustart wähle **Beitreten → Zuletzt besucht**. Wurde der Raum neu erstellt, fordere eine neue Einladung an. |

Die wichtigsten Verbindungsarten sind LAN und Radmin VPN. Steam P2P und Sprachchat sind experimentell. Spielt in einem vertrauenswürdigen Netzwerk. Nachrichten laufen über den Host. Veröffentliche keine Einladungen, Profildateien oder Kampagnenarchive.

<details>
<summary>Automatische Pausen und Wiederverbindung</summary>

Die Mod vergleicht Datum, Land, Partei, Berechtigungen und Kriege. Stellt sie zweimal hintereinander eine Abweichung fest, fordert sie die Daten erneut an. Für eine manuelle Prüfung wähle **Karte aktualisieren**.

Bricht die Verbindung zu einem Spieler ab, pausiert die Partie für alle. Drücke die **Leertaste**, sobald der Spieler zurück ist oder sein Platz freigegeben wurde. Prüfe nach dem Wiederverbinden die letzte Aktion. Befehle mit unbekanntem Ergebnis werden nicht automatisch wiederholt.

Der Ping umfasst die Übertragungszeit und die Wartezeit auf die Verarbeitung der Nachrichten auf beiden PCs. Steigt er nur bei der Übertragung von Spielständen, kann der Host die Übertragungsrate unter **Raum** begrenzen. Bei Verzögerungen in einer leeren Lobby vergleiche LAN und VPN, sofern beides verfügbar ist.

Bei einem Abbruch bleibt der Platz bis zu fünf Minuten reserviert. Starte nach einem Absturz den Launcher, öffne **Beitreten → Zuletzt besucht**, wähle den Raum und klicke auf **Verbinden**. Gib gegebenenfalls das Passwort erneut ein. Für deine bisherige Rolle brauchst du dieselbe offene Sitzung, den reservierten Platz und dasselbe Profil. Beim ausdrücklichen Verlassen oder Ausschluss wird der Platz frei. Nach einem Neustart erstellt der Host einen neuen Raum und lädt die gemeinsame Kopie.

</details>

<details>
<summary>Verbindungsverlauf und lokales Profil</summary>

`%LOCALAPPDATA%\Geoplanetical Coop\network-v5.json` enthält bis zu sechs letzte Verbindungen, favorisierte Räume, Einladungscodes, Daten für die Wiederverbindung und bis zu 96 Einträge zur Kampagnenbesetzung. Die Rückkehrdaten gelten 24 Stunden ab dem erfolgreichen Beitritt. Der Platz im offenen Raum bleibt bis zu fünf Minuten reserviert. Passwörter werden im Profil nicht gespeichert.

Gib diese Datei nicht weiter. **Leeren** bei den letzten Sitzungen entfernt den Verbindungsverlauf und die Rückkehrdaten. Die Kampagnenbesetzung bleibt im Profil erhalten.

</details>

<details>
<summary>Kompatibilität, Deaktivierung und Deinstallation</summary>

Stimmt die Prüfsumme der Simulation nach einem Spielupdate nicht mehr überein, warte auf eine kompatible Mod-Version. Ersetze keine Steam-Dateien, um die Prüfung zu umgehen. Die lokale Debug-Schnittstelle des Launchers unter `127.0.0.1` darf nur von diesem PC aus erreichbar sein.

Zum vorübergehenden Deaktivieren schalte die Mod unter **Mods** aus und starte das Spiel neu. Zum Entfernen schließe Spiel und Launcher, entferne die hinzugefügte Steam-Startoption und sichere die gewünschten Kampagnen. Lösche den Installationsordner der Mod und `%APPDATA%\Geoplanetical\mods\geoplanetical-coop\mod.json`. Um Verlauf und Besetzung zu entfernen, kannst du die Profildatei separat löschen. Normale Spielstände und andere Mods bleiben unberührt.

</details>

## Weitere Informationen

[120 Funktionen und Einschränkungen (Russisch)](../ВОЗМОЖНОСТИ.md) · [Entwicklertests (Russisch)](TESTING.md) · [Galerie](screenshots) · [Alle Releases](https://github.com/palinvita55-del/Geoplanetical-MP/releases)

## Aus dem Quellcode bauen

Diese Anleitung gilt für den aktuellen Branch. Für veröffentlichte Versionen siehe [Quellcode von rc.10 für Geoplanetical 1.2.8](https://github.com/palinvita55-del/Geoplanetical-MP/tree/v1.0.0-rc.10#сборка-из-исходников) oder [Archiv von 0.5.1 für Geoplanetical 1.2.7](https://github.com/palinvita55-del/Geoplanetical-MP/tree/v0.5.1).

Zum Spielen dient das win64-Archiv. Es enthält vier Module für die integrierte Prüfung im Spiel. Alle Tests, der Quellcode des Launchers und die Build-Einstellungen liegen im Quellcodearchiv. Entpacke es in ein eigenes Verzeichnis. Wenn du das Archiv verwendest, führe dort `git init` aus, damit der Launcher die Arbeitskopie ohne Release-Manifest erkennt.

Für den Launcher brauchst du Rust mit Unterstützung für die Edition 2024 und die MSVC-Werkzeuge. Lege zum Starten die 64-Bit-Windows-Version von Node.js 24.22.1 unter `runtime/node.exe` ab. Das fertige ZIP-Archiv enthält bereits beide ausführbaren Dateien.

```powershell
cargo test --locked --release
cargo build --locked --release
Copy-Item -LiteralPath .\target\release\geocoop.exe -Destination .\Geoplanetical-Coop.exe
```

`src` enthält den Launcher und den Netzwerktransport. Unter `web` liegen Oberfläche, Netzwerksitzungen und Spieladapter, unter `tests` die Tests. Die Befehle und erwarteten Ergebnisse stehen in `docs/TESTING.md` im Quellcodearchiv. Drittanbieterlizenzen findest du in [THIRD-PARTY-NOTICES.txt](../THIRD-PARTY-NOTICES.txt) und [runtime/LICENSE](../runtime/LICENSE).
