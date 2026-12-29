/* What viewers read, in English or Greek. The host's own buttons stay in English.
   The English text is the key, {0} and {1} are filled in, and *stars* make a word stand out. */
(function (root) {
  'use strict';
  const EL = {
    // the lobby
    'Send your song!': 'Στείλε το τραγούδι σου!',
    'Songs are closed': 'Τα τραγούδια έκλεισαν',
    'Type *!song* and a link in chat': 'Γράψε *!song* και ένα link στο chat',
    'from YouTube, Spotify, Apple Music or Deezer': 'από YouTube, Spotify, Apple Music ή Deezer',
    ' of {0}': ' από {0}',
    'Songs close in {0}': 'Κλείνουν σε {0}',
    '{0}, send a link to the song, not its name.': '{0}, στείλε link για το τραγούδι, όχι το όνομά του.',
    'The lineup is full, so {0}\'s song didn\'t fit.': 'Η λίστα γέμισε. Δεν χώρεσε το τραγούδι από {0}.',
    '{0} added {1} by {2}.': 'Από {0}: {1}, {2}.',
    '{0} asked for {1}, which is already in.': '{0}, το {1} είναι ήδη στη λίστα.',
    '{0}\'s song wasn\'t added. {1}': '{0}, το τραγούδι δεν μπήκε. {1}',
    'Send your song: type !song and a YouTube link. No link? Pick it here: {0}': 'Στείλε το τραγούδι σου: γράψε !song και ένα link από YouTube. Δεν έχεις link; Βρες το εδώ: {0}',
    // why a song didn't get in
    'That is a whole playlist, not a song.': 'Αυτό είναι ολόκληρη playlist, όχι τραγούδι.',
    'That is a whole playlist. Send one song.': 'Αυτό είναι ολόκληρη playlist. Στείλε ένα τραγούδι.',
    'Nothing found.': 'Δεν βρέθηκε.',
    'That YouTube video is private, removed, or blocked from other sites.': 'Το βίντεο είναι ιδιωτικό, σβησμένο ή δεν παίζει εκτός YouTube.',
    'That YouTube link is not a video or a playlist.': 'Αυτό το link δεν είναι βίντεο.',
    'Only YouTube, Spotify, Apple Music and Deezer links work here.': 'Μόνο link από YouTube, Spotify, Apple Music και Deezer.',
    'Could not reach Spotify. Try a YouTube link.': 'Το Spotify δεν απαντάει. Δοκίμασε link από YouTube.',
    'Spotify could not find that song.': 'Το Spotify δεν βρήκε το τραγούδι.',
    'Apple Music could not find that song.': 'Το Apple Music δεν βρήκε το τραγούδι.',
    'Deezer has no preview for that song.': 'Το Deezer δεν έχει δείγμα για αυτό το τραγούδι.',
    'Deezer is busy. Wait a few seconds and try again.': 'Το Deezer έχει κίνηση. Δοκίμασε ξανά σε λίγο.',
    // the page for sending a song
    'Send your song': 'Στείλε το τραγούδι σου',
    'It goes into the song battle on {0}\'s stream.': 'Θα παίξει στη μάχη τραγουδιών στο stream: {0}.',
    'It goes into the song battle on stream.': 'Θα παίξει στη μάχη τραγουδιών του stream.',
    'Song name or link': 'Όνομα τραγουδιού ή link',
    'Song name, or a link': 'Όνομα τραγουδιού ή link',
    'Find': 'Βρες το',
    'Listen': 'Άκου',
    'Stop': 'Στοπ',
    'No sound': 'Χωρίς ήχο',
    'Choose': 'Διάλεξε',
    'Looking…': 'Ψάχνω…',
    'Nothing found. Try the artist and the title.': 'Δεν βρέθηκε. Δοκίμασε καλλιτέχνη και τίτλο.',
    'Paste this in the chat and you\'re in:': 'Βάλε αυτό στο chat και μπήκες:',
    'Copy': 'Αντιγραφή',
    'Copied. Now paste it in chat': 'Έτοιμο. Βάλ\' το στο chat',
    'Open the chat': 'Άνοιξε το chat',
    'Pick another song': 'Άλλο τραγούδι',
    'Copy this:': 'Αντίγραψε αυτό:',
    // guessing the winner
    'Who wins it all?': 'Ποιο θα κερδίσει;',
    'Type *!pick* and a number in chat. Get it right for 5 points.': 'Γράψε *!pick* και έναν αριθμό στο chat. Αν το βρεις, παίρνεις 5 πόντους.',
    '1 pick': '1 ψήφος',
    '{0} picks': '{0} ψήφοι',
    // a battle
    'Type': 'Γράψε',
    'Final': 'Τελικός',
    'Semi-final': 'Ημιτελικός',
    'Quarter-final': 'Προημιτελικός',
    'Round of {0}': 'Φάση των {0}',
    'Challenger {0} of {1}': 'Διεκδικητής {0} από {1}',
    '{0} of {1}': '{0} από {1}',
    'against': 'κατά',
    'Tied! ': 'Ισοπαλία! ',
    'Everyone votes again.': 'Ψηφίζετε όλοι ξανά.',
    'Tied! Vote again': 'Ισοπαλία! Ξανά',
    '{0} wins it all. ': 'Μεγάλος νικητής: {0}. ',
    '{0} stays in. ': 'Περνάει: {0}. ',
    'Decided by a coin toss.': 'Το έκρινε το νόμισμα.',
    'Picked by the streamer.': 'Το διάλεξε ο streamer.',
    'The streamer overruled chat.': 'Ο streamer άλλαξε την απόφαση του chat.',
    '{0} to {1}.': '{0} - {1}.',
    '1 vote in.': '1 ψήφος ως τώρα.',
    '{0} votes in.': '{0} ψήφοι ως τώρα.',
    'Coin toss!': 'Στρίψαμε νόμισμα!',
    'Streamer\'s call!': 'Απόφαση streamer!',
    'Clean sweep!': 'Σαρωτική νίκη!',
    'Knockout!': 'Νοκ άουτ!',
    'By a hair!': 'Στο τσακ!',
    'Wins on points!': 'Νίκη στα σημεία!',
    '{0} is all in!': '{0}: όλα μέσα!',
    'The final, with a twist': 'Ο τελικός, με ανατροπή',
    'This round has a twist': 'Αυτός ο γύρος έχει ανατροπή',
    'Last two standing': 'Έμειναν δύο',
    'The final': 'Ο τελικός',
    // twists
    'Blind': 'Στα τυφλά',
    'Titles and covers stay hidden until the vote is in.': 'Τίτλοι και εξώφυλλα κρύβονται μέχρι να ψηφίσετε.',
    'Secret ballot': 'Μυστική ψηφοφορία',
    'Nobody sees the count until time runs out.': 'Κανείς δεν βλέπει τις ψήφους μέχρι το τέλος.',
    'Vote it out': 'Διώξε το',
    'Vote for the song you want gone.': 'Ψήφισε το τραγούδι που θέλεις να φύγει.',
    'Chipmunk': 'Στο γρήγορο',
    'Both songs play too fast.': 'Και τα δύο παίζουν πολύ γρήγορα.',
    'Syrup': 'Στο αργό',
    'Both songs play too slow.': 'Και τα δύο παίζουν πολύ αργά.',
    'Five seconds': 'Πέντε δευτερόλεπτα',
    'Five seconds of each song. That is all you get.': 'Πέντε δευτερόλεπτα από το καθένα. Αυτό είναι όλο.',
    'Double points': 'Διπλοί πόντοι',
    'A good vote is worth twice as much.': 'Η σωστή ψήφος μετράει διπλά.',
    // the end
    '{0} wins it all.': '{0}. Ο μεγάλος νικητής.',
    'Brought by {0}': 'Το έφερε: {0}',
    ' Brought by {0}.': ' Το έφερε: {0}.',
    'Called it from the start: {0}.': 'Το είχαν βρει από την αρχή: {0}.',
    'Best ears in chat': 'Τα καλύτερα αυτιά',
    'Knocked out': 'Έμειναν έξω',
    '1 point': '1 πόντος',
    '{0} points': '{0} πόντοι',
    '{0} to {1}': '{0} - {1}',
  };
  let now = 'en';
  function T(text, ...v) { return ((now === 'el' && EL[text]) || text).replace(/\{(\d)\}/g, (m, i) => v[i]); }
  /* For counts: T.n(3, 'point') */
  T.n = (n, word) => n === 1 ? T('1 ' + word) : T(`{0} ${word}s`, n);
  /* The same, with *stars* turned into bold */
  T.rich = (text, ...v) => T(text, ...v).split('*').map((s, i) => i % 2 ? root.UI.h('b', {}, s) : s);
  /* 'Quarter-final, 2 of 4' */
  T.round = label => label.split(', ').map(s => {
    const nums = s.match(/\d+/g) || [];
    let i = 0;
    return T(s.replace(/\d+/g, () => `{${i++}}`), ...nums);
  }).join(' · ');
  T.use = lang => { now = lang === 'el' ? 'el' : 'en'; };
  T.lang = () => now;
  root.T = T;
})(window);
