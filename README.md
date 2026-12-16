## Lokal in IntelliJ starten

1. ZIP in einen neuen Ordner entpacken und den Ordner mit package.json in IntelliJ öffnen. Node.js ab 18 und npm müssen verfügbar sein. Keine zusätzlichen Pakete nötig.
2. Im Terminal `npm run dev` ausführen und die angezeigte Adresse öffnen. Bei belegtem Port wird der nächste gewählt. Änderungen an template.html werden nach Neuladen sichtbar. Mit Strg+C stoppen.
3. Der Standardstart ist eine lokale Demo. Sie nutzt weder Anmeldung noch externe Daten. Notizen und Prüfstatus bleiben im Browserspeicher derselben Adresse. Zum Zurücksetzen die Schaltfläche in der Demo verwenden.
4. Optional nach Einrichtung der Datenbank und Benutzer unten in .env.local eine Zeile mit SUPABASE_PUBLISHABLE_KEY=sb_publishable_DEINWERT hinterlegen und `npm run dev:live` ausführen. Achtung, hier werden Änderungen wirklich in Supabase gespeichert. Für `npm run build` den Schlüssel als Umgebungsvariable setzen. Vercel nutzt nur die Live-Version.

# W.A.W. Ankauf · GitHub und Vercel

Diese Version greift auf das bestehende WAW-Supabase-Projekt rbetonqjtensdqurkyga zu. n8n und das private ChatGPT-Dashboard bleiben bestehen. Beide Oberflächen arbeiten nach Einrichtung mit denselben Angeboten und Notizen. Kein Kundenversand. Die Anmeldung erfolgt über Supabase Auth mit E-Mail und Passwort. Das HTML ist öffentlich abrufbar, die Datenabfrage ist geschützt.

## Einrichtung

1. Im bestehenden Supabase-Projekt unter SQL Editor den vollständigen Inhalt von setup.sql prüfen und einmal ausführen. Die Tabellen public.waw_manual_review und public.inbound_messages sowie die Ansicht public.waw_latest_offer_v1 müssen bereits bestehen.
2. Unter Authentication → Users ein persönliches Konto mit eigener bestätigter Adresse und starkem Passwort einrichten. Die User UID kopieren. Die App hat keine Registrierung. Im SQL Editor den Platzhalter durch die echte UID ersetzen und nur den folgenden Befehl ausführen.

```sql
insert into waw_private.reviewers(user_id) values ('HIER-DIE-UID-EINSETZEN') on conflict do nothing;
```

Jedes weitere Teammitglied braucht ein eigenes Konto und eine separate Freigabe. Zum Entziehen der Berechtigung die UID im folgenden Befehl ersetzen.

```sql
delete from waw_private.reviewers where user_id='HIER-DIE-UID-EINSETZEN';
```

3. Unter https://github.com/new ein privates Repository anlegen. Die entpackten Dateien direkt in dessen oberste Ebene hochladen. Keine Zugangsdaten, Kundendaten, .env-Dateien oder Datenbankexporte hochladen.
4. Über https://vercel.com/new das Repository importieren, Framework Other und Stammverzeichnis ./ wählen. vercel.json legt den Build und Ausgabeordner fest. Unter Environment Variables SUPABASE_PUBLISHABLE_KEY für Production anlegen. Der Wert kommt aus den API Keys des WAW-Projekts und beginnt mit sb_publishable_. Ausschließlich diesen öffentlichen Schlüssel verwenden. Er wird beim Build ins HTML geschrieben. Keine Secret- oder Service-Role-Schlüssel einsetzen. Ohne passenden Schlüssel stoppt der Build, auch bei Preview-Deployments.
5. Deploy wählen. Vor produktiver Nutzung mit eigenem Login die Testangebote prüfen, bei einem Testangebot eine Notiz speichern, neu laden und erneut anmelden. In einem privaten Fenster ohne Anmeldung dürfen keine Angebote erscheinen. Optional unter Domains eine eigene Subdomain verbinden. Die aktuelle ChatGPT-Seite bis zum erfolgreichen Test weiterverwenden.

## Betrieb

Ein Klick auf Aktualisieren lädt den aktuellen Stand. Die App hält den Zugangstoken nur im Arbeitsspeicher. Nach einem Neuladen oder bei abgelaufener Sitzung erneut anmelden. Ungespeicherte Notizen vorher sichern. Status und Notiz gehören zur jeweiligen Bewertung. Bei einer Neubewertung wird der neue Stand separat geprüft. Bei gleichzeitigen Änderungen zählt der letzte Speichervorgang.
