export const DICT = {
  fi: {
    brand: 'Vieraspysäköinti',
    aptPrefix: 'As.',
    mapTitle: 'Pihakartta',
    liveConnected: 'Reaaliaikainen',
    liveOffline: 'Yhdistetään...',

    gateEyebrow: 'Taloyhtiön vieraspysäköinti',
    gateHeading: 'Kirjaudu sisään PIN-koodilla',
    gateSub: 'Ei tunnuksia tai salasanoja — valitse vain asuntosi ja syötä taloyhtiön yhteinen PIN-koodi.',
    pinLabel: 'Taloyhtiön PIN-koodi',
    pinContinue: 'Jatka',
    gateAptLabel: 'Valitse asuntosi',
    gateSpotLabel: 'Oletuspaikka, jota yleensä lainaat',
    gateSpotHint: 'Voit vaihtaa tätä myöhemmin milloin vain (esim. oma pihapaikka D6 tai piha-alueen numeropaikka 22–29).',
    aptConfirm: 'Avaa pysäköintisivu',
    gatePrivacyNote: 'Ei evästeitä tai seurantaa. Valintasi tallennetaan vain tämän laitteen localStorage-muistiin.',

    chipToday: 'Tänään',
    chipTomorrow: 'Huomenna',
    chipWeekend: 'Viikonloppu',
    filterDate: 'Päivä',
    filterStart: 'Alkaa',
    filterEnd: 'Päättyy',

    statFree: (n) => `${n} vapaana`,
    statTaken: (n) => `${n} varattu`,
    statClosed: (n) => `${n} suljettu`,
    legFree: 'Vapaa',
    legTaken: 'Varattu',
    legClosed: 'Suljettu',
    mapFocusIsland: 'Keskipiha 22–29',
    mapExpand: '⤢ Suurenna',
    mapCloseFs: 'Sulje ✕',
    mapLandmarkRock: 'AVOKALLIO',
    mapLandmarkPlay1: 'LEIKKI',
    mapLandmarkPlay2: 'OLESKELU',
    mapLandmarkTech: 'TEKN',

    spotLabel: (label) => `Paikka ${label}`,
    spotZoneFront: 'Pihapaikka talon edessä',
    spotZoneIsland: 'Keskipihan numeropaikka',
    spotFreeBadge: 'Vapaa',
    spotTakenBadge: 'Varattu',
    spotClosedBadge: 'Suljettu',
    spotSelectPrompt: 'Klikkaa kartalta mitä tahansa autopaikkaa nähdäksesi tilan tai varataksesi vapaan paikan.',
    spotFreeSub: (owner, range) => `Avoinna ilman hyväksyntää (${owner}) · ${range}`,
    spotTakenSub: (lender, borrower, range) => `${lender} → ${borrower} · ${range}`,
    spotClosedSub: 'Oletuksena suljettu. Omistaja voi avata paikan vapaaksi tai hyväksyä pyynnön.',
    reserveSpotBtn: (label) => `Varaa paikka ${label}`,
    openThisSpotBtn: (label) => `Avaa paikka ${label} vapaaksi`,
    requestViaWaBtn: 'Pyydä paikkaa WhatsAppissa',
    ownOpenWindowHint: 'Tämä on oma avaamasi vapaa aikaväli.',

    btnRequestSpot: '+ Pyydä autopaikkaa',
    btnOpenMySpot: 'Avaa oma paikka vapaaksi',

    openRequestsHeading: (n) => `AVOIMET PYYNNÖT (${n})`,
    confirmedBookingsHeading: (n) => `VAHVISTETUT VARAUKSET (${n})`,
    openWindowsHeading: (n) => `AVATUT VAPAAT AJAT (${n})`,
    emptyRequests: 'Ei avoimia paikkapyyntöjä juuri nyt.',
    emptyBookings: 'Ei vahvistettuja lainauksia tulossa.',
    emptyWindows: 'Kukaan ei ole vielä avannut automaattisesti varattavia aikoja.',

    badgeOpen: 'Avoin',
    badgeToday: 'Tänään',
    badgeConfirmed: 'Vahvistettu',
    badgeFilled: 'Täytetty',
    requestedBy: (apt) => `Pyytäjä: As. ${apt}`,
    offerMySpotBtn: (spot) => `Tarjoa omaa paikkaani (${spot})`,
    changeSpotLink: 'Vaihda tarjottavaa paikkaa',
    cancelRequestBtn: 'Peruuta pyyntö',
    shareWaBtn: 'Jaa WhatsAppiin',
    copyMsgBtn: 'Kopioi viesti',
    reclaimBtn: 'Ota paikka takaisin',
    releaseBtn: 'Vapauta paikka',
    closeWindowBtn: 'Sulje vapaa aika',

    spotlightOpenTitle: 'Avoin paikkapyyntö',
    spotlightFilledTitle: 'Pyyntö on jo täytetty',
    spotlightFilledDesc: (spot, lender, borrower) => `Paikka ${spot} (${lender} → ${borrower}) on jo vahvistettu tälle ajalle.`,
    spotlightBackBtn: 'Näytä koko pihakartta',
    waTipBanner: 'Muista reagoida 👍 alkuperäiseen WhatsApp-viestiin, jotta muut näkevät pyynnön täyttyneen.',
    reclaimHint: 'Suunnitelmat muuttuivat? Voit ottaa paikkasi takaisin yhdellä painalluksella.',
    ownRequestNote: 'Tämä on oma pyyntösi. Jaa linkki WhatsApp-ryhmään, jotta naapuri voi tarjota paikkaansa.',

    modalRequestTitle: 'Pyydä autopaikkaa',
    modalAvailTitle: 'Avaa oma paikka vapaaksi',
    modalReserveTitle: (spot) => `Varaa paikka ${spot}`,
    modalSettingsTitle: 'Omat asetukset',
    modalReclaimTitle: 'Paikka otettu takaisin',
    modalOfferedTitle: 'Paikka tarjottu!',

    fieldSpot: 'Autopaikka',
    fieldDate: 'Päivämäärä',
    fieldStart: 'Alkaa',
    fieldEnd: 'Päättyy',
    fieldEndDate: 'Päättymispäivä',
    fieldNote: 'Lisätiedot (valinnainen)',
    notePlaceholder: 'Esim. perhettä kylässä (älä laita nimiä tai rekisterinumeroa)',
    waPreviewLabel: 'WhatsApp-viestin esikatselu',
    postAndShareWa: 'Julkaise ja jaa WhatsAppiin',
    postOnlyBtn: 'Julkaise vain sivulle',
    saveOpenWindow: 'Avaa paikka ilman hyväksyntää',
    confirmReserve: 'Vahvista varaus',
    availHint: 'Naapurit näkevät paikan vihreänä kartalla ja voivat varata siitä haluamansa osan (tai koko ajan) ilman hyväksyntää. Voit silti ottaa paikan takaisin milloin vain.',
    reserveWindowLabel: (owner, range) => `Avoinna (${owner}): ${range}`,
    reservePartialHint: 'Voit varata koko ajan tai vain osan siitä (esim. pelkän lauantai-iltapäivän).',
    remainingFreeLabel: 'Jäljellä vapaana:',
    alreadyBookedLabel: 'Jo varattu:',
    badgePartiallyBooked: 'Osittain varattu',
    autoAssignBanner: (n) =>
      n === 1
        ? '✨ 1 vapaa paikka saatavilla tälle ajalle — järjestelmä varaa sen sinulle automaattisesti ilman WhatsApp-viestiä!'
        : `✨ ${n} vapaata paikkaa saatavilla tälle ajalle — järjestelmä arpoo yhden sinulle automaattisesti ilman WhatsApp-viestiä!`,
    autoAssignBtn: 'Varaa vapaa paikka automaattisesti',
    modalAutoAssignedTitle: 'Paikka varattu automaattisesti!',
    autoAssignedBody: (spot, lender, range) =>
      `Järjestelmä löysi vapaan paikan ja varasi sinulle paikan ${spot} (${lender}) ajalle ${range}. WhatsApp-viestiä ei tarvittu!`,
    toastAvailAutoFilled: (spot, count) =>
      `Paikka ${spot} avattu ja täytti automaattisesti ${count} avoimen pyynnön!`,
    errOutsideWindow: 'Valitun ajan pitää mahtua vapaaseen aikaväliin.',
    settingsAptLabel: 'Asuntosi',
    settingsSpotLabel: 'Oletuspaikka lainattavaksi',
    settingsSaveBtn: 'Tallenna asetukset',
    settingsForgetBtn: 'Unohda tämä laite / Kirjaudu ulos',
    settingsPrivacy: 'Tämä sivu ei käytä evästeitä eikä analytiikkaa. Vanhat varaukset poistetaan automaattisesti 7 päivän kuluttua.',

    reclaimDoneBody: (spot, borrower) => `Paikka ${spot} on taas sinun. Asunnon ${borrower} pyyntö avattiin automaattisesti uudelleen sivulle, jotta joku toinen naapuri voi auttaa.`,
    notifyWaBtn: 'Ilmoita WhatsAppissa',
    offeredDoneBody: (spot, borrower) => `Kiitos! Paikka ${spot} on nyt varattu asunnolle ${borrower}.`,

    waRequestMsg: (range, link, note) =>
      `Moi naapurit! Tarvitsisin 1 autopaikan ${range}${note ? ` (${note})` : ''}. Tarjoa omaa paikkaasi tästä: ${link}`,
    waReclaimMsg: (spot, borrower, range, link) =>
      `Moi As. ${borrower}! Suunnitelmat muuttuivat ja tarvitsen paikan ${spot} takaisin (${range}). Avasin pyyntösi uudelleen tästä jos jollain muulla on paikka vapaana: ${link}`,

    toastCopied: 'Viesti kopioitu leikepöydälle!',
    toastBooked: (spot) => `Paikka ${spot} varattu!`,
    toastAvailSaved: (spot) => `Paikka ${spot} avattu vapaaksi!`,
    toastAvailClosed: 'Vapaa aikaväli suljettu.',
    toastReqCreated: 'Pyyntö julkaistu!',
    toastReqCancelled: 'Pyyntö peruutettu.',
    toastReleased: 'Varaus vapautettu.',
    toastSettingsSaved: 'Asetukset tallennettu.',
    errInvalidPin: 'Väärä PIN-koodi. Yritä uudelleen.',
    errRateLimited: 'Liian monta väärää yritystä. Yritä uudelleen 15 min kuluttua.',
    errInvalidTime: 'Päättymisajan pitää olla alkamisajan jälkeen.',
    errGeneric: 'Toiminto epäonnistui. Yritä uudelleen.',
    errAlreadyFilled: 'Toinen naapuri ehti jo tarjota paikkaansa tähän pyyntöön.',
    errSpotBooked: 'Tällä paikalla on jo varaus kyseisenä aikana.',
    errSelfBooking: 'Et voi varata omaa paikkaasi.',
    errSelfOffer: 'Et voi tarjota paikkaa omaan pyyntöösi.',
  },

  en: {
    brand: 'Community Parking',
    aptPrefix: 'Apt',
    mapTitle: 'Courtyard Map',
    liveConnected: 'Live',
    liveOffline: 'Reconnecting...',

    gateEyebrow: 'Community Guest Parking',
    gateHeading: 'Enter Community PIN',
    gateSub: 'No accounts or passwords — just enter the shared community PIN and pick your apartment.',
    pinLabel: 'Community PIN',
    pinContinue: 'Continue',
    gateAptLabel: 'Choose your apartment',
    gateSpotLabel: 'Default spot you usually lend',
    gateSpotHint: 'You can change this anytime (e.g., your house-front spot D6 or courtyard numbered spot 22–29).',
    aptConfirm: 'Open Parking Board',
    gatePrivacyNote: 'Zero cookies or tracking. Preferences stay strictly in this device’s localStorage.',

    chipToday: 'Today',
    chipTomorrow: 'Tomorrow',
    chipWeekend: 'Weekend',
    filterDate: 'Date',
    filterStart: 'From',
    filterEnd: 'To',

    statFree: (n) => `${n} free`,
    statTaken: (n) => `${n} taken`,
    statClosed: (n) => `${n} closed`,
    legFree: 'Free',
    legTaken: 'Taken',
    legClosed: 'Closed',
    mapFocusIsland: 'Center 22–29',
    mapExpand: '⤢ Expand',
    mapCloseFs: 'Close ✕',
    mapLandmarkRock: 'BEDROCK',
    mapLandmarkPlay1: 'PLAY',
    mapLandmarkPlay2: 'LOUNGE',
    mapLandmarkTech: 'TECH',

    spotLabel: (label) => `Spot ${label}`,
    spotZoneFront: 'House-front parking spot',
    spotZoneIsland: 'Central courtyard numbered spot',
    spotFreeBadge: 'Free',
    spotTakenBadge: 'Taken',
    spotClosedBadge: 'Closed',
    spotSelectPrompt: 'Tap any parking bay on the map to inspect its status or reserve a free spot.',
    spotFreeSub: (owner, range) => `Instant booking (${owner}) · ${range}`,
    spotTakenSub: (lender, borrower, range) => `${lender} → ${borrower} · ${range}`,
    spotClosedSub: 'Closed by default. Owners can open an auto-approved window or accept a request.',
    reserveSpotBtn: (label) => `Reserve Spot ${label}`,
    openThisSpotBtn: (label) => `Open Spot ${label} as Free`,
    requestViaWaBtn: 'Request a Spot in WhatsApp',
    ownOpenWindowHint: 'This is your own open availability window.',

    btnRequestSpot: '+ Request a Spot',
    btnOpenMySpot: 'Open My Spot as Free',

    openRequestsHeading: (n) => `OPEN REQUESTS (${n})`,
    confirmedBookingsHeading: (n) => `CONFIRMED BOOKINGS (${n})`,
    openWindowsHeading: (n) => `OPEN FREE WINDOWS (${n})`,
    emptyRequests: 'No open parking requests right now.',
    emptyBookings: 'No upcoming confirmed bookings.',
    emptyWindows: 'No auto-approved free windows listed yet.',

    badgeOpen: 'Open',
    badgeToday: 'Today',
    badgeConfirmed: 'Confirmed',
    badgeFilled: 'Filled',
    requestedBy: (apt) => `Requested by Apt ${apt}`,
    offerMySpotBtn: (spot) => `Offer My Spot (${spot})`,
    changeSpotLink: 'Change spot to lend',
    cancelRequestBtn: 'Cancel request',
    shareWaBtn: 'Share to WhatsApp',
    copyMsgBtn: 'Copy message',
    reclaimBtn: 'Reclaim spot',
    releaseBtn: 'Release spot',
    closeWindowBtn: 'Close free window',

    spotlightOpenTitle: 'Open Parking Request',
    spotlightFilledTitle: 'Already Filled',
    spotlightFilledDesc: (spot, lender, borrower) => `Spot ${spot} (${lender} → ${borrower}) is already confirmed for this time.`,
    spotlightBackBtn: 'View full courtyard map',
    waTipBanner: 'Remember to react 👍 to the original WhatsApp message so neighbors know it is filled.',
    reclaimHint: 'Plans changed? You can reclaim your spot anytime in one tap.',
    ownRequestNote: 'This is your own request. Share the link in the WhatsApp group so a neighbor can offer their spot.',

    modalRequestTitle: 'Request a Parking Spot',
    modalAvailTitle: 'Open My Spot as Free',
    modalReserveTitle: (spot) => `Reserve Spot ${spot}`,
    modalSettingsTitle: 'Your Settings',
    modalReclaimTitle: 'Spot Reclaimed',
    modalOfferedTitle: 'Spot Offered!',

    fieldSpot: 'Parking spot',
    fieldDate: 'Date',
    fieldStart: 'From',
    fieldEnd: 'To',
    fieldEndDate: 'End date',
    fieldNote: 'Notes (optional)',
    notePlaceholder: 'e.g. Family visiting (avoid full names or license plates)',
    waPreviewLabel: 'WhatsApp message preview',
    postAndShareWa: 'Post & Share to WhatsApp',
    postOnlyBtn: 'Post to board only',
    saveOpenWindow: 'Open for instant booking',
    confirmReserve: 'Confirm Reservation',
    availHint: 'Neighbors will see your spot green on the map and can book all or part of it instantly. You can still reclaim it anytime.',
    reserveWindowLabel: (owner, range) => `Open window (${owner}): ${range}`,
    reservePartialHint: 'You can book the whole window or just a partial slot (e.g., Saturday afternoon only).',
    remainingFreeLabel: 'Remaining free:',
    alreadyBookedLabel: 'Already booked:',
    badgePartiallyBooked: 'Partially booked',
    autoAssignBanner: (n) =>
      n === 1
        ? '✨ 1 free spot is available for this time — it will be automatically assigned to you without messaging WhatsApp!'
        : `✨ ${n} free spots are available for this time — one will be randomly assigned to you automatically without messaging WhatsApp!`,
    autoAssignBtn: 'Auto-assign a Free Spot',
    modalAutoAssignedTitle: 'Spot Automatically Assigned!',
    autoAssignedBody: (spot, lender, range) =>
      `A free spot matched your time! Spot ${spot} (${lender}) is now confirmed for ${range}. No WhatsApp message needed!`,
    toastAvailAutoFilled: (spot, count) =>
      `Spot ${spot} opened and automatically filled ${count} open request(s)!`,
    errOutsideWindow: 'Selected time must fall within an available free slot.',
    settingsAptLabel: 'Your apartment',
    settingsSpotLabel: 'Default spot to lend',
    settingsSaveBtn: 'Save settings',
    settingsForgetBtn: 'Forget this device / Sign out',
    settingsPrivacy: 'Zero cookies and zero analytics. Past bookings and requests are automatically purged after 7 days.',

    reclaimDoneBody: (spot, borrower) => `Spot ${spot} is yours again. Apt ${borrower}'s request was automatically re-opened on the board so another neighbor can help.`,
    notifyWaBtn: 'Notify in WhatsApp',
    offeredDoneBody: (spot, borrower) => `Thank you! Spot ${spot} is now confirmed for Apt ${borrower}.`,

    waRequestMsg: (range, link, note) =>
      `Hi neighbors! Need 1 parking spot ${range}${note ? ` (${note})` : ''}. Tap to offer yours: ${link}`,
    waReclaimMsg: (spot, borrower, range, link) =>
      `Hi Apt ${borrower}! Plans changed and I need Spot ${spot} back (${range}). I re-opened your request here in case another neighbor has a spare spot: ${link}`,

    toastCopied: 'Message copied to clipboard!',
    toastBooked: (spot) => `Spot ${spot} reserved!`,
    toastAvailSaved: (spot) => `Spot ${spot} is now open as Free!`,
    toastAvailClosed: 'Free window closed.',
    toastReqCreated: 'Request posted!',
    toastReqCancelled: 'Request cancelled.',
    toastReleased: 'Booking released.',
    toastSettingsSaved: 'Settings saved.',
    errInvalidPin: 'Incorrect community PIN. Please try again.',
    errRateLimited: 'Too many failed attempts. Please wait 15 minutes.',
    errInvalidTime: 'End time must be after start time.',
    errGeneric: 'Something went wrong. Please try again.',
    errAlreadyFilled: 'Another neighbor already offered a spot for this request.',
    errSpotBooked: 'This spot already has a booking during that time.',
    errSelfBooking: 'You cannot reserve your own spot.',
    errSelfOffer: 'You cannot offer a spot for your own request.',
  },
};

export function formatRange(startMs, endMs, lang) {
  const locale = lang === 'fi' ? 'fi-FI' : 'en-GB';
  const s = new Date(startMs);
  const e = new Date(endMs);
  const sameDay =
    s.getFullYear() === e.getFullYear() &&
    s.getMonth() === e.getMonth() &&
    s.getDate() === e.getDate();

  const dateFmt = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: lang === 'fi' ? 'numeric' : 'short',
  });
  const timeFmt = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const t1 = timeFmt.format(s).replace('.', ':');
  const t2 = timeFmt.format(e).replace('.', ':');
  if (sameDay) {
    return `${dateFmt.format(s)} · ${t1}–${t2}`;
  }
  return `${dateFmt.format(s)} ${t1} – ${dateFmt.format(e)} ${t2}`;
}

export function isToday(ms) {
  const d = new Date(ms);
  const now = new Date();
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
}
