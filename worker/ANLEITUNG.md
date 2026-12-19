# Cube-Update einrichten (einmalig, ca. 5 Minuten)

Cube lässt Web-Apps den Kalender nicht direkt abrufen. Deshalb braucht Flybook eine kleine
Weiterleitung, die nur dir gehört. Sie läuft kostenlos bei Cloudflare, speichert nichts und
antwortet ausschließlich der Flybook-App.

## 1. Weiterleitung anlegen (am PC)
1. Auf https://dash.cloudflare.com/sign-up ein kostenloses Konto anlegen und die E-Mail bestätigen.
2. Links **Workers & Pages** (bzw. **Compute → Workers & Pages**) öffnen → **Create** →
   **Start with Hello World!** (Vorlage „Hello World“).
3. Als Namen z. B. `flybook-cube` eintragen → **Deploy**.
4. **Edit code** anklicken, den gesamten Beispielcode löschen und den Inhalt von
   [`cube-proxy.js`](cube-proxy.js) einfügen → **Deploy**.
5. Unter **Settings → Observability** die Logs ausschalten (falls eingeschaltet).
6. Die Adresse des Workers kopieren, sie sieht so aus: `https://flybook-cube.<dein-name>.workers.dev`

## 2. In Flybook eintragen (am iPhone)
1. In Cube: **Calendar → My Calendar → Copy link to clipboard**.
2. In Flybook: Zahnrad → **Automatisches Update** → Link bei **Kalenderlink** einfügen.
   Er wird sofort verschlüsselt gespeichert und das Feld wieder geleert.
3. Bei **Weiterleitung** die Worker-Adresse aus Schritt 1.6 eintragen.
4. **Jetzt aktualisieren** antippen. Später genügt das ↻-Symbol im Dienstplan.

## Sicherheit
- Kein Passwort wird gespeichert oder übertragen. Der Kalenderlink ist der einzige Schlüssel.
- Der Link liegt nur auf dem iPhone, mit AES-256 verschlüsselt, und ist nicht in Sicherungsdateien enthalten.
- Der Worker kennt den Link nur für die Dauer eines Abrufs (im Header, nicht in der Adresse) und speichert nichts.
- Falls der Link je in falsche Hände gerät: In Cube unter Calendar **Delete** und einen neuen Link erzeugen.
