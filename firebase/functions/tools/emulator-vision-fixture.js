const {OPENROUTER_ENDPOINT} = require("../aiConfig");

const detections = [
  {box_2d: [117, 172, 416, 366], label: "pair_1"},
  {box_2d: [172, 623, 427, 892], label: "pair_1"},
  {box_2d: [612, 173, 867, 405], label: "pair_2"},
  {box_2d: [616, 650, 909, 845], label: "pair_2"},
];

const fetch = global.fetch;

global.fetch = (input, options) => {
  if (String(input) !== OPENROUTER_ENDPOINT) {
    return fetch(input, options);
  }
  if (process.env.FUNCTIONS_EMULATOR !== "true" ||
      process.env.GCLOUD_PROJECT !== "demo-pairsorter") {
    throw new Error("The vision fixture requires the demo Functions emulator.");
  }

  return Promise.resolve(global.Response.json({
    choices: [{message: {content: JSON.stringify(detections)}}],
  }));
};
