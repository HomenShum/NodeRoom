"use strict";

// ExcelJS only needs the streaming parser. Keep filesystem extraction unavailable.
module.exports = Object.freeze({ Parse: require("unzipper").Parse });
