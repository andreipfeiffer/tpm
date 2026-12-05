// Every Web Awesome component the pages use, imported up front. It is bundled into main.js, which the
// layout loads with blocking="render", so the browser waits for these definitions before it draws the page. Without it,
// each page was first drawn with bare, unstyled tags that then snapped into place: a flicker on every
// page change. Browsers that ignore blocking="render" fall back to the `wa-cloak` class on <html>.
// Using a new component? Add it here (the autoloader in main.js still catches anything missed, but
// only after the first paint, loading it file by file from /vendor/webawesome).
import "/vendor/webawesome/components/badge/badge.js";
import "/vendor/webawesome/components/button/button.js";
import "/vendor/webawesome/components/callout/callout.js";
import "/vendor/webawesome/components/card/card.js";
import "/vendor/webawesome/components/dialog/dialog.js";
import "/vendor/webawesome/components/icon/icon.js";
import "/vendor/webawesome/components/input/input.js";
import "/vendor/webawesome/components/option/option.js";
import "/vendor/webawesome/components/radio/radio.js";
import "/vendor/webawesome/components/radio-group/radio-group.js";
import "/vendor/webawesome/components/select/select.js";
import "/vendor/webawesome/components/tag/tag.js";
import "/vendor/webawesome/components/textarea/textarea.js";
