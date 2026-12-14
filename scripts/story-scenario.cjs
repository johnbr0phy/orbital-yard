// Injected by the offline capture and simulation tools only. The playable page
// has no controls, URL parameters or global variables for scripting a battle.
module.exports = function setStoryScenario(force) {
  if (!force) return;
  const story = battleAI.story, setup = story.setup;
  story.setup = function (env) {
    story.setup = setup;
    env.force = {...env.force, ...force, objective: force.objective || 'ANNIHILATE'};
    return setup.call(story, env);
  };
};
