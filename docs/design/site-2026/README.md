# Henteplan · tre utkast

Åpne `index.html` direkte. Den mørke verktøylinjen styrer utkast, tilstand og tema.
Bruk `?v=1`, `?v=2` eller `?v=3`. Legg til `&state=plan` for å se samme eksempel som i bildene.

1. **Bilen** samler søk og hentedager i én kolonne under en tegnet renovasjonsbil.
2. **Nabolaget** beholder illustrasjonen og serifskriften fra dagens side.
3. **Kalenderen** viser datoene ved siden av søket på stor skjerm og under på mobil.

Skriv «Lade» og velg Lade alle 10. Prøv «Eksempelveien 35» for oppganger,
«Testgata 8» for driftsfeil eller «Ukjentveien» for ingen treff.
Bruk piltaster og Enter for å velge, Esc for å gå tilbake.
Alle viste hentinger og nedlastede kalenderfiler er eksempler.
Abonnement for Lade alle 10 kopierer den virkelige lenken. Fiktive adresser bruker demo.invalid.
OpenClaw-banneret er utelatt siden samme instruks fungerer med flere agenter.

## Resend og API, 30. desember 2026

På [Resend](https://resend.com) lå «Copy agent prompt» ved siden av «Get started» i toppseksjonen.
Klikk kopierte «Fetch and follow the instructions at https://resend.com/setup.md to set up Resend for me.»
Knappen viste «Prompt copied!» og gikk så tilbake til opprinnelig tekst.
Her kopieres hele [instruksen](agent-prompt.md) slik at oppsettet ikke krever en egen instruksjonsside.

Testet mot https://henteplan.no/api/v1 med postnummer 7041 og Lade alle 10.
`/detect` ga trv, `/search` ga 550ee378-d305-4452-86ca-6c9d042ec32b,
`/schedule` ga hentinger og `/schedule.ics` ga VCALENDAR. Alle fire svarte HTTP 200.
