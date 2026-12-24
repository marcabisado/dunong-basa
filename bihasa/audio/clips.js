/* Recorded audio. For each language: the exact text spoken -> its clip.
   f: file under /bihasa/audio/. w: when each word starts, in seconds (optional, moves the word highlight).
     BIHASA.clips.en["God made the sea and the fish."]={f:"en/abc123.mp3",w:[0,0.31,0.62,0.8,1.2,1.35,1.5]};
     BIHASA.clips.fil["Pakinggan ang salita, tapos i-tap ito."]={f:"fil/def456.mp3"};
   Anything not listed here is spoken by the phone's own voice. */
Object.assign(BIHASA.clips.en,{});
Object.assign(BIHASA.clips.fil,{});
