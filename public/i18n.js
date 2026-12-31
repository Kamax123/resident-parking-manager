export const DICT = {
  fi: {
    brandFull: 'Vieraspysäköinti',
    brandShort: 'Pysäköinti',
    aptPrefix: 'As.',
    langSwitchAria: 'Kielen valinta',
    mainNavAria: 'Päävalikko',
    aptSettingsAria: 'Asunnon ja paikan asetukset',
    offlineBanner: 'Yhteys katkesi — yhdistetään uudelleen…',

    // 2-Step Community Password Gate
    gateStep1Badge: 'Vaihe 1 / 2',
    gateStep2Badge: 'Vaihe 2 / 2',
    gateHeading: 'Tervetuloa vieraspysäköintiin',
    gateSub: 'Syötä taloyhtiön yhteinen salasana (väh. 16 merkkiä). Et tarvitse omaa tiliä.',
    pinLabel: 'Taloyhtiön salasana',
    pinPlaceholder: 'Syötä taloyhtiön salasana',
    pinHint: 'Syötät salasanan vain kerran tälle laitteelle.',
    pinShow: 'Näytä',
    pinHide: 'Piilota',
    pinShowAria: 'Näytä salasana',
    pinHideAria: 'Piilota salasana',
    pinContinue: 'Jatka',
    gateAptHeading: 'Valitse oma asuntosi',
    gateAptSub: 'Näin näet oman paikkasi ja naapurit tietävät, kuka lainaa tai varaa paikan.',
    gateAptLabel: 'Oma asuntosi',
    gateSpotLabel: 'Oletuspaikka, jota yleensä lainaat',
    gateSpotHint: 'Voit vaihtaa tätä myöhemmin milloin vain.',
    aptConfirm: 'Avaa pysäköinti',
    gatePrivacyNote: 'Ei evästeitä, ei seurantaa, ei henkilötietoja. Valintasi tallennetaan vain tälle laitteelle.',

    // 4-Tab Navigation
    tabBook: 'Varaa',
    tabRequests: 'Pyynnöt',
    tabBookings: 'Varaukset',
    tabSpace: 'Oma paikka',

    // Tab 1: Book / Map
    bookHeading: 'Milloin tarvitset paikan?',
    chipToday: 'Tänään',
    chipTomorrow: 'Huomenna',
    chipWeekend: 'Viikonloppu',
    filterDate: 'Päivä',
    filterStart: 'Alkaa',
    filterEnd: 'Päättyy',
    statusFreeCount: (n) =>
      n === 1 ? '1 vapaa paikka valitulle ajalle' : `${n} vapaata paikkaa valitulle ajalle`,
    statusNoFree: 'Ei vapaita paikkoja tälle ajalle — voit pyytää paikkaa naapureilta.',
    viewList: 'Lista',
    viewMap: 'Kartta',
    viewSwitcherAria: 'Näkymän valinta',
    availableSpotsHeading: (n) => `Vapaat paikat (${n})`,
    askNeighborsTitle: 'Tarvitsetko paikan tälle ajalle?',
    askNeighborsDesc: 'Lähetä pyyntö naapureille. Ensimmäinen vapaa naapuri voi tarjota oman paikkansa yhdellä napautuksella.',
    askNeighborsBtn: 'Pyydä paikkaa naapureilta',
    askNeighborsOtherBtn: 'Pyydä paikkaa muulle ajalle',
    otherTimesBanner: (n) =>
      n === 1
        ? 'Muina aikoina on 1 avattu paikka → Katso Varaukset'
        : `Muina aikoina on ${n} avattua paikkaa → Katso Varaukset`,
    allSpotsToggle: (n) => `Näytä kaikki ${n} paikkaa`,
    allSpotsHide: 'Piilota kaikki paikat',
    zoneIslandHeading: 'Keskipiha (22–29)',
    zoneFrontHeading: 'Pihapaikat talojen edessä',

    // Courtyard Map
    mapTitle: 'Pihakartta',
    mapRegionAria: 'Taloyhtiön pihakartta',
    mapZoomGroupAria: 'Kartan suurennos',
    zoomOutAria: 'Loitonna karttaa',
    zoomInAria: 'Lähennä karttaa',
    zoomResetAria: 'Palauta kartan koko',
    mapFocusIsland: 'Keskipiha 22–29',
    mapFocusIslandShort: '22–29',
    mapExpand: 'Koko näyttö',
    mapCloseFs: 'Sulje',
    mapFsAria: 'Suurennettu pihakartta',
    mapKeyFree: 'Vapaa',
    mapKeyTaken: 'Varattu',
    mapKeyClosed: 'Suljettu',
    mapKeyMine: 'Oma paikka',
    mapLandmarkRock: 'AVOKALLIO',
    mapLandmarkPlay1: 'LEIKKI',
    mapLandmarkPlay2: 'OLESKELU',
    mapLandmarkTech: 'TEKN',
    mapTapPrompt: 'Napauta mitä tahansa paikkaa kartalla nähdäksesi tiedot.',
    mapBayAria: (label, statusLabel, isOwn) =>
      `Paikka ${label}, ${statusLabel}${isOwn ? ', oma paikkasi' : ''}`,

    // Spot details & statuses
    spotLabel: (label) => `Paikka ${label}`,
    spotZoneFront: 'Talon edessä',
    spotZoneIsland: 'Keskipiha',
    badgeReadyToBook: 'Heti varattavissa',
    badgeFree: 'Vapaa',
    badgeTaken: 'Varattu',
    badgeClosed: 'Suljettu',
    badgeMine: 'Oma paikkasi',
    badgeYourOpenSpot: 'Oma avattu paikkasi',
    badgeWaiting: 'Odottaa naapuria',
    badgeOpenRequest: 'Avoin pyyntö',
    badgeMyBooking: 'Oma varaus',
    badgeLentOut: 'Lainattu naapurille',
    badgeFilled: 'Täytetty',
    badgeToday: 'Tänään',
    badgePartiallyBooked: 'Osittain varattu',
    spotFreeSub: (owner, range) => `${owner} avasi paikan · ${range}`,
    spotTakenSub: (lender, borrower, range) => `${lender} → ${borrower} · ${range}`,
    spotClosedSub: 'Paikka on yksityinen (suljettu). Vain paikan omistaja voi avata sen.',
    spotClosedMineSub: 'Oma paikkasi on nyt suljettu muilta. Voit avata sen naapureille, kun et tarvitse sitä.',
    ownOpenWindowHint: 'Olet avannut tämän paikan naapureille.',
    bookSpotBtn: (label) => `Varaa paikka ${label}`,
    openThisSpotBtn: (label) => `Avaa paikka ${label} vapaaksi`,
    askNeighborsFromSpotBtn: 'Pyydä paikkaa naapureilta',

    // Tab 2: Requests
    requestsTitle: 'Paikkapyynnöt',
    requestsSubtitle: 'Auta naapuria tarjoamalla paikkaasi tai tee oma pyyntö',
    newRequestBtn: '+ Uusi pyyntö',
    neighborRequestsHeading: (n) => `Naapureiden pyynnöt (${n})`,
    myRequestsHeading: (n) => `Omat avoimet pyynnöt (${n})`,
    emptyNeighborRequests: 'Ei avoimia naapureiden pyyntöjä juuri nyt.',
    emptyMyRequests: 'Sinulla ei ole avoimia paikkapyyntöjä.',
    requestedBy: (apt) => `Pyytäjä: As. ${apt}`,
    spotToOfferLabel: 'Tarjottava paikka',
    offerMySpotBtn: (spot) => `Tarjoa omaa paikkaani (${spot})`,
    shareWaBtn: 'Jaa WhatsAppiin',
    copyMsgBtn: 'Kopioi viesti',
    cancelRequestBtn: 'Peruuta pyyntö',

    // Tab 3: Bookings
    bookingsTitle: 'Varaukset',
    bookingsSubtitle: 'Omat varauksesi sekä koko pihan tulevat ajat',
    myUpcomingHeading: (n) => `Omat tulevat varaukset (${n})`,
    communityScheduleHeading: 'Koko pihan aikataulu',
    scheduleFilterAria: 'Suodata aikataulua',
    filterAll: (n) => `Kaikki (${n})`,
    filterReserved: (n) => `Varaukset (${n})`,
    filterOpenSpots: (n) => `Vapaat ajat (${n})`,
    emptyScheduleAll: 'Ei tulevia varauksia tai avattuja vapaita aikoja.',
    emptyScheduleReserved: 'Ei tulevia vahvistettuja varauksia.',
    emptyScheduleOpen: 'Ei avattuja vapaita aikoja juuri nyt.',
    goBookBtn: 'Varaa paikka',
    lenderLine: (apt) => `Lainaaja: As. ${apt}`,
    borrowerLine: (apt) => `Varaaja: As. ${apt}`,
    ownerLine: (apt) => `Omistaja: As. ${apt}`,
    dayToday: 'Tänään',
    dayTomorrow: 'Huomenna',
    cancelBookingBtn: 'Peruuta varaus',
    reclaimBtn: 'Ota paikka takaisin',
    closeFreeTimeBtn: 'Sulje vapaa aika',

    // Tab 4: My Space
    spaceTitle: 'Oma paikkasi',
    spaceSubtitle: (apt) => `Asunto ${apt}`,
    openMySpotBtn: 'Avaa oma paikka vapaaksi',
    spaceHelperText: 'Naapurit voivat varata paikkasi vapaana aikana. Voit ottaa sen takaisin yhdellä napautuksella.',
    spaceStatusClosed: 'Suljettu',
    spaceStatusOpen: 'Avoinna naapureille',
    spaceStatusLent: (apt) => `Lainattu asunnolle ${apt}`,
    spaceStatusOpenAndLent: (apt) => `Avoinna · Lainattu (${apt})`,
    lentOutHeading: (n) => `Lainattu naapureille (${n})`,
    myOpenWindowsHeading: (n) => `Omat avatut ajat (${n})`,
    emptyLentOut: 'Paikkaasi ei ole tällä hetkellä lainattu kenellekään.',
    emptyMyOpenWindows: 'Paikkasi on nyt suljettu muilta. Avaa se yllä olevasta napista, kun et itse tarvitse sitä.',
    settingsCardTitle: 'Asunto ja oletuspaikka',
    settingsCardDesc: (apt, spotLabel) => `Asunto ${apt} · Oletuspaikka: Paikka ${spotLabel}`,
    changeAptOrSpotBtn: 'Vaihda asuntoa tai paikkaa',

    // Deep-Link Spotlight (/r/:id)
    spotlightOpenTitle: 'Avoin paikkapyyntö',
    spotlightFilledTitle: 'Pyyntö on jo täytetty',
    spotlightFilledDesc: (spot, lender, borrower) => `Paikka ${spot} (${lender} → ${borrower}) on jo vahvistettu tälle ajalle.`,
    spotlightBackBtn: 'Sulje ja näytä pysäköinti',
    waTipBanner: 'Muista reagoida 👍 alkuperäiseen WhatsApp-viestiin, jotta muut näkevät pyynnön täyttyneen.',
    reclaimHint: 'Suunnitelmat muuttuivat? Voit ottaa paikkasi takaisin milloin vain.',
    ownRequestNote: 'Tämä on oma pyyntösi. Jaa linkki WhatsApp-ryhmään, jotta naapuri voi tarjota paikkaansa.',

    // Modals & Forms
    closeAria: 'Sulje',
    doneBtn: 'Valmis',
    cancelBtn: 'Peruuta',
    modalRequestTitle: 'Pyydä paikkaa naapureilta',
    modalAvailTitle: 'Avaa oma paikka vapaaksi',
    modalReserveTitle: (spot) => `Varaa paikka ${spot}`,
    modalSettingsTitle: 'Asunto ja oletuspaikka',
    modalReclaimTitle: 'Paikka otettu takaisin',
    modalOfferedTitle: 'Paikka tarjottu!',
    modalAutoAssignedTitle: 'Paikka varattu!',

    fieldSpot: 'Autopaikka',
    fieldDate: 'Päivä',
    fieldStartDate: 'Alkamispäivä',
    fieldStart: 'Alkaa',
    fieldEnd: 'Päättyy',
    fieldEndDate: 'Päättymispäivä',
    bookOvernightToggle: 'Varaa yön yli / päättyy eri päivänä',
    multiDayToggle: 'Yön yli / päättyy eri päivänä (esim. viikonloppu)',
    fieldNote: 'Lisätieto (valinnainen)',
    notePlaceholder: 'Esim. vieraita (ei nimiä)',
    waPreviewLabel: 'WhatsApp-viestin esikatselu',
    postAndShareWa: 'Julkaise ja jaa WhatsAppiin',
    postOnlyBtn: 'Julkaise vain tälle sivulle',
    saveOpenWindow: 'Avaa paikka naapureille',
    confirmReserve: 'Vahvista varaus',
    availHint: 'Naapurit näkevät paikan vapaana ja voivat varata sen heti. Voit silti ottaa paikan takaisin milloin vain.',
    reserveWindowLabel: (owner, range) => `Vapaana (${owner}): ${range}`,
    reservePartialHint: 'Voit varata koko ajan tai vain osan siitä.',
    pickFreeSlotHeading: 'Valitse vapaa aika (napauta täyttääksesi):',
    remainingFreeLabel: 'Vapaana:',
    alreadyBookedLabel: 'Varattu:',
    autoAssignBanner: (n) =>
      n === 1
        ? 'Hyvä uutinen! Valitulle ajalle on jo 1 vapaa paikka. Voit varata paikan heti ilman WhatsApp-viestiä.'
        : `Hyvä uutinen! Valitulle ajalle on jo ${n} vapaata paikkaa. Voit varata paikan heti ilman WhatsApp-viestiä.`,
    autoAssignBtn: 'Varaa vapaa paikka heti',
    autoAssignedBody: (spot, lender, range) =>
      `Sinulle varattiin vapaa paikka ${spot} (${lender}) ajalle ${range}. WhatsApp-viestiä ei tarvittu!`,
    toastAvailAutoFilled: (spot, count) =>
      `Paikka ${spot} avattiin ja täytti samalla ${count} avoimen pyynnön!`,
    errOutsideWindow: 'Valitun ajan pitää mahtua vapaaseen aikaväliin.',

    settingsAptLabel: 'Oma asuntosi',
    settingsSpotLabel: 'Oletuspaikka, jota lainaat',
    settingsSaveBtn: 'Tallenna muutokset',
    settingsForgetBtn: 'Kirjaudu ulos tältä laitteelta',
    settingsPrivacy: 'Ei evästeitä eikä seurantaa. Vanhat varaukset poistetaan automaattisesti 7 päivän kuluttua.',

    // Confirmation Modals (6 sensitive actions)
    confirmOfferTitle: 'Tarjoatko oman paikkasi?',
    confirmOfferBody: (spot, requesterApt, range) =>
      `Tarjoat paikan ${spot} asunnolle ${requesterApt} ajalle ${range}. Jos suunnitelmasi muuttuvat, voit ottaa paikan takaisin milloin vain.`,
    confirmOfferYes: 'Kyllä, tarjoa paikka',
    confirmOfferNo: 'Peruuta',

    confirmReclaimTitle: 'Otetaanko paikka takaisin?',
    confirmReclaimBody: (spot, borrowerApt, range) =>
      `Paikka ${spot} palautuu sinulle heti (${range}). Asunnon ${borrowerApt} pyyntö avataan automaattisesti uudelleen, ja saat valmiin WhatsApp-viestin ilmoittamista varten.`,
    confirmReclaimYes: 'Kyllä, ota takaisin',
    confirmReclaimNo: 'Pidä lainattuna',

    confirmCancelBookingTitle: 'Peruutetaanko varaus?',
    confirmCancelBookingBody: (spot, range) =>
      `Vapautat paikan ${spot} ajalta ${range}. Varaus poistuu sinulta heti.`,
    confirmCancelBookingYes: 'Kyllä, peruuta varaus',
    confirmCancelBookingNo: 'Pidä varaus',

    confirmCloseWindowTitle: 'Suljetaanko vapaa aika?',
    confirmCloseWindowBody: (spot, range) =>
      `Paikka ${spot} ei ole enää varattavissa ajalla ${range}. Jo vahvistetut varaukset säilyvät ennallaan.`,
    confirmCloseWindowYes: 'Kyllä, sulje vapaa aika',
    confirmCloseWindowNo: 'Pidä vapaana',

    confirmCancelReqTitle: 'Peruutetaanko pyyntö?',
    confirmCancelReqBody: (range) =>
      `Paikkapyyntösi ajalle ${range} poistetaan sivulta.`,
    confirmCancelReqYes: 'Kyllä, peruuta pyyntö',
    confirmCancelReqNo: 'Pidä pyyntö',

    confirmSignOutTitle: 'Kirjaudutaanko ulos?',
    confirmSignOutBody: 'Tämän laitteen kirjautuminen ja asuntovalinta poistetaan. Voit kirjautua takaisin milloin vain taloyhtiön salasanalla.',
    confirmSignOutYes: 'Kirjaudu ulos',
    confirmSignOutNo: 'Peruuta',

    // Post-action modals & WhatsApp templates
    reclaimDoneBody: (spot, borrower) =>
      `Paikka ${spot} on taas sinun. Asunnon ${borrower} pyyntö avattiin uudelleen sivulle, jotta toinen naapuri voi auttaa.`,
    notifyWaBtn: 'Lähetä WhatsApp-viesti',
    offeredDoneBody: (spot, borrower) => `Kiitos! Paikka ${spot} on nyt varattu asunnolle ${borrower}.`,

    waRequestMsg: (range, link, note) =>
      `Moi naapurit! Tarvitsisin 1 autopaikan ${range}${note ? ` (${note})` : ''}. Tarjoa omaa paikkaasi tästä: ${link}`,
    waReclaimMsg: (spot, borrower, range, link) =>
      `Moi As. ${borrower}! Suunnitelmat muuttuivat ja tarvitsen paikan ${spot} takaisin (${range}). Avasin pyyntösi uudelleen tästä jos jollain muulla on paikka vapaana: ${link}`,

    // Toasts & Errors
    toastCopied: 'Viesti kopioitu leikepöydälle.',
    toastBooked: (spot) => `Paikka ${spot} varattu!`,
    toastAvailSaved: (spot) => `Paikka ${spot} avattu naapureille!`,
    toastAvailClosed: 'Vapaa aika suljettu.',
    toastReqCreated: 'Pyyntö julkaistu!',
    toastReqCancelled: 'Pyyntö peruutettu.',
    toastBookingCancelled: 'Varaus peruutettu.',
    toastSettingsSaved: 'Asetukset tallennettu.',
    errInvalidPassword: 'Väärä salasana. Tarkista salasana ja yritä uudelleen.',
    errPasswordTooShort: 'Salasanassa pitää olla vähintään 16 merkkiä.',
    errAuthNotConfigured: 'Kirjautumista ei ole vielä otettu käyttöön Firebase-konsolissa.',
    errNetworkError: 'Verkkovirhe. Tarkista internetyhteys ja yritä uudelleen.',
    errRateLimited: 'Liian monta väärää yritystä. Odota hetki ja yritä uudelleen.',
    errInvalidTime: 'Päättymisajan pitää olla alkamisajan jälkeen.',
    errGeneric: 'Toiminto epäonnistui. Yritä uudelleen.',
    errAlreadyFilled: 'Toinen naapuri ehti jo tarjota paikkaansa tähän pyyntöön.',
    errSpotBooked: 'Tällä paikalla on jo varaus kyseisenä aikana.',
    errSelfBooking: 'Et voi varata omaa paikkaasi.',
    errSelfOffer: 'Et voi tarjota paikkaa omaan pyyntöösi.',
    errNotSpotOwner: 'Vain paikan omistaja voi avata tai tarjota tätä paikkaa.',
    errWindowOverlap: 'Tällä paikalla on jo avoin aika päällekkäin valitun ajan kanssa.',
  },

  en: {
    brandFull: 'Guest Parking',
    brandShort: 'Parking',
    aptPrefix: 'Apt',
    langSwitchAria: 'Language switcher',
    mainNavAria: 'Main navigation',
    aptSettingsAria: 'Apartment and spot settings',
    offlineBanner: 'Connection lost — reconnecting…',

    // 2-Step Community Password Gate
    gateStep1Badge: 'Step 1 of 2',
    gateStep2Badge: 'Step 2 of 2',
    gateHeading: 'Welcome to Guest Parking',
    gateSub: 'Enter your community password (at least 16 characters). No personal account needed.',
    pinLabel: 'Community password',
    pinPlaceholder: 'Enter community password',
    pinHint: 'You only enter the password once on this device.',
    pinShow: 'Show',
    pinHide: 'Hide',
    pinShowAria: 'Show password',
    pinHideAria: 'Hide password',
    pinContinue: 'Continue',
    gateAptHeading: 'Choose your apartment',
    gateAptSub: 'This shows your spot and lets neighbors know which apartment booked or lent a spot.',
    gateAptLabel: 'Your apartment',
    gateSpotLabel: 'Default spot you usually lend',
    gateSpotHint: 'You can change this anytime later.',
    aptConfirm: 'Open Parking',
    gatePrivacyNote: 'No cookies, no tracking, no personal data. Your choice is saved only on this device.',

    // 4-Tab Navigation
    tabBook: 'Book',
    tabRequests: 'Requests',
    tabBookings: 'Bookings',
    tabSpace: 'My Space',

    // Tab 1: Book / Map
    bookHeading: 'When do you need a spot?',
    chipToday: 'Today',
    chipTomorrow: 'Tomorrow',
    chipWeekend: 'Weekend',
    filterDate: 'Date',
    filterStart: 'From',
    filterEnd: 'To',
    statusFreeCount: (n) =>
      n === 1 ? '1 free spot for this time' : `${n} free spots for this time`,
    statusNoFree: 'No free spots for this time — you can ask neighbors.',
    viewList: 'List',
    viewMap: 'Map',
    viewSwitcherAria: 'View switcher',
    availableSpotsHeading: (n) => `Available spots (${n})`,
    askNeighborsTitle: 'Need a spot for this time?',
    askNeighborsDesc: 'Send a request to neighbors. The first neighbor with a spare spot can offer it in one tap.',
    askNeighborsBtn: 'Ask neighbors for a spot',
    askNeighborsOtherBtn: 'Ask neighbors for another time',
    otherTimesBanner: (n) =>
      n === 1
        ? '1 open spot available at another time → View Bookings'
        : `${n} open spots available at other times → View Bookings`,
    allSpotsToggle: (n) => `Show all ${n} spots`,
    allSpotsHide: 'Hide all spots',
    zoneIslandHeading: 'Central courtyard (22–29)',
    zoneFrontHeading: 'House-front spots',

    // Courtyard Map
    mapTitle: 'Courtyard Map',
    mapRegionAria: 'Community courtyard parking map',
    mapZoomGroupAria: 'Map zoom',
    zoomOutAria: 'Zoom out map',
    zoomInAria: 'Zoom in map',
    zoomResetAria: 'Reset map zoom',
    mapFocusIsland: 'Center 22–29',
    mapFocusIslandShort: '22–29',
    mapExpand: 'Fullscreen',
    mapCloseFs: 'Close',
    mapFsAria: 'Fullscreen courtyard map',
    mapKeyFree: 'Free',
    mapKeyTaken: 'Reserved',
    mapKeyClosed: 'Closed',
    mapKeyMine: 'Your spot',
    mapLandmarkRock: 'BEDROCK',
    mapLandmarkPlay1: 'PLAY',
    mapLandmarkPlay2: 'LOUNGE',
    mapLandmarkTech: 'TECH',
    mapTapPrompt: 'Tap any parking bay on the map to see its details.',
    mapBayAria: (label, statusLabel, isOwn) =>
      `Spot ${label}, ${statusLabel}${isOwn ? ', your spot' : ''}`,

    // Spot details & statuses
    spotLabel: (label) => `Spot ${label}`,
    spotZoneFront: 'House-front',
    spotZoneIsland: 'Central courtyard',
    badgeReadyToBook: 'Ready to book',
    badgeFree: 'Free',
    badgeTaken: 'Reserved',
    badgeClosed: 'Closed',
    badgeMine: 'Your spot',
    badgeYourOpenSpot: 'Your open spot',
    badgeWaiting: 'Waiting for a neighbor',
    badgeOpenRequest: 'Open request',
    badgeMyBooking: 'Your booking',
    badgeLentOut: 'Lent to neighbor',
    badgeFilled: 'Filled',
    badgeToday: 'Today',
    badgePartiallyBooked: 'Partially booked',
    spotFreeSub: (owner, range) => `Opened by ${owner} · ${range}`,
    spotTakenSub: (lender, borrower, range) => `${lender} → ${borrower} · ${range}`,
    spotClosedSub: 'Private (closed) by default. Only the spot owner can open it.',
    spotClosedMineSub: 'Your spot is private right now. Open it whenever you are away and want to share it.',
    ownOpenWindowHint: 'You opened this spot for neighbors.',
    bookSpotBtn: (label) => `Book Spot ${label}`,
    openThisSpotBtn: (label) => `Open Spot ${label} for neighbors`,
    askNeighborsFromSpotBtn: 'Ask neighbors for a spot',

    // Tab 2: Requests
    requestsTitle: 'Parking Requests',
    requestsSubtitle: 'Help a neighbor by offering your spot, or post your own request',
    newRequestBtn: '+ New request',
    neighborRequestsHeading: (n) => `Neighbor requests (${n})`,
    myRequestsHeading: (n) => `Your open requests (${n})`,
    emptyNeighborRequests: 'No open neighbor requests right now.',
    emptyMyRequests: 'You have no open parking requests.',
    requestedBy: (apt) => `Requested by Apt ${apt}`,
    spotToOfferLabel: 'Spot to offer',
    offerMySpotBtn: (spot) => `Offer my spot (${spot})`,
    shareWaBtn: 'Share in WhatsApp',
    copyMsgBtn: 'Copy message',
    cancelRequestBtn: 'Cancel request',

    // Tab 3: Bookings
    bookingsTitle: 'Bookings',
    bookingsSubtitle: 'Your upcoming bookings and the full courtyard schedule',
    myUpcomingHeading: (n) => `Your upcoming bookings (${n})`,
    communityScheduleHeading: 'Courtyard schedule',
    scheduleFilterAria: 'Filter schedule',
    filterAll: (n) => `All (${n})`,
    filterReserved: (n) => `Reserved (${n})`,
    filterOpenSpots: (n) => `Open spots (${n})`,
    emptyScheduleAll: 'No upcoming bookings or open free times.',
    emptyScheduleReserved: 'No upcoming confirmed bookings.',
    emptyScheduleOpen: 'No open free times right now.',
    goBookBtn: 'Book a spot',
    lenderLine: (apt) => `From Apt ${apt}`,
    borrowerLine: (apt) => `Booked by Apt ${apt}`,
    ownerLine: (apt) => `Owner: Apt ${apt}`,
    dayToday: 'Today',
    dayTomorrow: 'Tomorrow',
    cancelBookingBtn: 'Cancel booking',
    reclaimBtn: 'Reclaim spot',
    closeFreeTimeBtn: 'Close free time',

    // Tab 4: My Space
    spaceTitle: 'Your parking space',
    spaceSubtitle: (apt) => `Apartment ${apt}`,
    openMySpotBtn: 'Open my spot for neighbors',
    spaceHelperText: 'Neighbors can book your spot while it is free. You can reclaim it anytime in one tap.',
    spaceStatusClosed: 'Private (closed)',
    spaceStatusOpen: 'Open for neighbors',
    spaceStatusLent: (apt) => `Lent to Apt ${apt}`,
    spaceStatusOpenAndLent: (apt) => `Open · Lent (${apt})`,
    lentOutHeading: (n) => `Lent to neighbors (${n})`,
    myOpenWindowsHeading: (n) => `Your open free times (${n})`,
    emptyLentOut: 'Your spot is not currently lent out to anyone.',
    emptyMyOpenWindows: 'Your spot is private right now. Use the button above when you are away and want to share it.',
    settingsCardTitle: 'Apartment & default spot',
    settingsCardDesc: (apt, spotLabel) => `Apartment ${apt} · Default spot: Spot ${spotLabel}`,
    changeAptOrSpotBtn: 'Change apartment or spot',

    // Deep-Link Spotlight (/r/:id)
    spotlightOpenTitle: 'Open parking request',
    spotlightFilledTitle: 'Already filled',
    spotlightFilledDesc: (spot, lender, borrower) => `Spot ${spot} (${lender} → ${borrower}) is already confirmed for this time.`,
    spotlightBackBtn: 'Close and view parking',
    waTipBanner: 'Remember to react 👍 to the original WhatsApp message so neighbors know it is filled.',
    reclaimHint: 'Plans changed? You can reclaim your spot anytime in one tap.',
    ownRequestNote: 'This is your own request. Share the link in the WhatsApp group so a neighbor can offer their spot.',

    // Modals & Forms
    closeAria: 'Close',
    doneBtn: 'Done',
    cancelBtn: 'Cancel',
    modalRequestTitle: 'Ask neighbors for a spot',
    modalAvailTitle: 'Open my spot for neighbors',
    modalReserveTitle: (spot) => `Book Spot ${spot}`,
    modalSettingsTitle: 'Apartment & default spot',
    modalReclaimTitle: 'Spot reclaimed',
    modalOfferedTitle: 'Spot offered!',
    modalAutoAssignedTitle: 'Spot booked!',

    fieldSpot: 'Parking spot',
    fieldDate: 'Date',
    fieldStartDate: 'Start date',
    fieldStart: 'From',
    fieldEnd: 'To',
    fieldEndDate: 'End date',
    bookOvernightToggle: 'Book overnight / ends on a different day',
    multiDayToggle: 'Overnight / ends on a different day (e.g. weekend)',
    fieldNote: 'Note (optional)',
    notePlaceholder: 'e.g. Guests (no names/plates)',
    waPreviewLabel: 'WhatsApp message preview',
    postAndShareWa: 'Post & share in WhatsApp',
    postOnlyBtn: 'Post on this page only',
    saveOpenWindow: 'Open spot for neighbors',
    confirmReserve: 'Confirm booking',
    availHint: 'Neighbors will see your spot as free and can book it right away. You can still reclaim it anytime.',
    reserveWindowLabel: (owner, range) => `Available (${owner}): ${range}`,
    reservePartialHint: 'You can book the whole time or just part of it.',
    pickFreeSlotHeading: 'Pick an available time (tap to fill):',
    remainingFreeLabel: 'Still free:',
    alreadyBookedLabel: 'Booked:',
    autoAssignBanner: (n) =>
      n === 1
        ? 'Good news! 1 free spot already matches this time. You can book right away without WhatsApp.'
        : `Good news! ${n} free spots already match this time. You can book right away without WhatsApp.`,
    autoAssignBtn: 'Book free spot now',
    autoAssignedBody: (spot, lender, range) =>
      `A free spot matched your time! Spot ${spot} (${lender}) is now booked for ${range}. No WhatsApp message needed!`,
    toastAvailAutoFilled: (spot, count) =>
      `Spot ${spot} opened and automatically filled ${count} open request(s)!`,
    errOutsideWindow: 'Selected time must fall inside an available free time.',

    settingsAptLabel: 'Your apartment',
    settingsSpotLabel: 'Default spot to lend',
    settingsSaveBtn: 'Save changes',
    settingsForgetBtn: 'Sign out on this device',
    settingsPrivacy: 'No cookies and no tracking. Past bookings and requests are automatically removed after 7 days.',

    // Confirmation Modals (6 sensitive actions)
    confirmOfferTitle: 'Offer your parking spot?',
    confirmOfferBody: (spot, requesterApt, range) =>
      `You are offering Spot ${spot} to Apt ${requesterApt} for ${range}. If your plans change, you can reclaim it anytime.`,
    confirmOfferYes: 'Yes, offer spot',
    confirmOfferNo: 'Cancel',

    confirmReclaimTitle: 'Reclaim your parking spot?',
    confirmReclaimBody: (spot, borrowerApt, range) =>
      `Spot ${spot} will return to you immediately (${range}). Apt ${borrowerApt}'s request will re-open automatically, and you will get a ready WhatsApp message to let them know.`,
    confirmReclaimYes: 'Yes, reclaim spot',
    confirmReclaimNo: 'Keep lent out',

    confirmCancelBookingTitle: 'Cancel your booking?',
    confirmCancelBookingBody: (spot, range) =>
      `You are freeing up Spot ${spot} for ${range}. Your booking will be removed immediately.`,
    confirmCancelBookingYes: 'Yes, cancel booking',
    confirmCancelBookingNo: 'Keep booking',

    confirmCloseWindowTitle: 'Close free time?',
    confirmCloseWindowBody: (spot, range) =>
      `Spot ${spot} will no longer be open for new bookings during ${range}. Existing confirmed bookings remain unchanged.`,
    confirmCloseWindowYes: 'Yes, close free time',
    confirmCloseWindowNo: 'Keep open',

    confirmCancelReqTitle: 'Cancel your request?',
    confirmCancelReqBody: (range) =>
      `Your parking request for ${range} will be removed from the board.`,
    confirmCancelReqYes: 'Yes, cancel request',
    confirmCancelReqNo: 'Keep request',

    confirmSignOutTitle: 'Sign out on this device?',
    confirmSignOutBody: 'Your saved session and apartment choice on this device will be cleared. You can sign back in anytime with the community password.',
    confirmSignOutYes: 'Sign out',
    confirmSignOutNo: 'Cancel',

    // Post-action modals & WhatsApp templates
    reclaimDoneBody: (spot, borrower) =>
      `Spot ${spot} is yours again. Apt ${borrower}'s request was re-opened on the board so another neighbor can help.`,
    notifyWaBtn: 'Send WhatsApp message',
    offeredDoneBody: (spot, borrower) => `Thank you! Spot ${spot} is now booked for Apt ${borrower}.`,

    waRequestMsg: (range, link, note) =>
      `Hi neighbors! Need 1 parking spot ${range}${note ? ` (${note})` : ''}. Tap to offer yours: ${link}`,
    waReclaimMsg: (spot, borrower, range, link) =>
      `Hi Apt ${borrower}! Plans changed and I need Spot ${spot} back (${range}). I re-opened your request here in case another neighbor has a spare spot: ${link}`,

    // Toasts & Errors
    toastCopied: 'Message copied to clipboard.',
    toastBooked: (spot) => `Spot ${spot} booked!`,
    toastAvailSaved: (spot) => `Spot ${spot} is now open for neighbors!`,
    toastAvailClosed: 'Free time closed.',
    toastReqCreated: 'Request posted!',
    toastReqCancelled: 'Request cancelled.',
    toastBookingCancelled: 'Booking cancelled.',
    toastSettingsSaved: 'Settings saved.',
    errInvalidPassword: 'Incorrect password. Please check and try again.',
    errPasswordTooShort: 'Password must be at least 16 characters long.',
    errAuthNotConfigured: 'Sign-in is not yet enabled in the Firebase Console.',
    errNetworkError: 'Network error. Please check your internet connection and try again.',
    errRateLimited: 'Too many failed attempts. Please wait a moment and try again.',
    errInvalidTime: 'End time must be after start time.',
    errGeneric: 'Something went wrong. Please try again.',
    errAlreadyFilled: 'Another neighbor already offered a spot for this request.',
    errSpotBooked: 'This spot already has a booking during that time.',
    errSelfBooking: 'You cannot book your own spot.',
    errSelfOffer: 'You cannot offer a spot for your own request.',
    errNotSpotOwner: 'Only the owner of this spot can open or offer it.',
    errWindowOverlap: 'This spot already has an open free time overlapping that time.',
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

export function getDayKey(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function formatDayHeading(ms, lang) {
  const dict = DICT[lang] || DICT.fi;
  const locale = lang === 'fi' ? 'fi-FI' : 'en-GB';
  const d = new Date(ms);
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const targetStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((targetStart - todayStart) / 86400000);

  const dateStr = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: lang === 'fi' ? 'numeric' : 'short',
  }).format(d);

  if (diffDays === 0) return `${dict.dayToday} · ${dateStr}`;
  if (diffDays === 1) return `${dict.dayTomorrow} · ${dateStr}`;
  return dateStr;
}
