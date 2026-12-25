// Central live state & cross-module actions bridge
export const state = {};
export const actions = {};

export function bindState(descriptors) {
  Object.defineProperties(state, descriptors);
}

export function registerActions(actionMap) {
  Object.assign(actions, actionMap);
}
