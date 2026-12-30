Sett opp Henteplan for meg. Spør etter gateadresse og postnummer hvis du mangler dem. Bruk GET på https://henteplan.no/api/v1 med URL-kodede verdier.

1. Finn provider.id med /detect?postalCode={postnummer}. Søk med /search?provider={id}&q={gateadresse}. Be meg velge blant results[].label ved flere treff. Be om korrigering hvis leverandør eller adresse mangler.
2. Bruk valgt provider og locationId i /schedule?provider={provider}&locationId={locationId}. Vis kommende pickups gruppert etter date, med alle avfallstyper (fraction).
3. Spør om jeg vil abonnere eller ha varsler. For abonnement, legg til /schedule.ics?provider={provider}&locationId={locationId} med full basisadresse i kalenderen min, eller gi meg lenken og vis hvordan. For varsler, avtal tid og kanal og lag en daglig jobb i Europe/Oslo som sjekker planen og bare varsler om neste dags hentinger. Test oppsettet og si hva som gjenstår.
