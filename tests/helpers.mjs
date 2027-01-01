import ejs from 'ejs';
import {
  VERSION,
  assembleWorldbookSource,
  buildWorldbookJson,
} from '../build.mjs';

let cachedCompiled = null;

function getCompiledTemplates() {
  if (!cachedCompiled) {
    const wb = buildWorldbookJson(assembleWorldbookSource(), VERSION);
    cachedCompiled = {
      plot: ejs.compile(wb.entries['0'].content),
      update: ejs.compile(wb.entries['1'].content),
      raw: wb,
    };
  }
  return cachedCompiled;
}

export function makeFloorMsg({ isUser = false, isSystem = false, mes = '', statData = null }) {
  const msg = {
    is_user: isUser,
    is_system: isSystem,
    mes,
  };
  if (statData) {
    msg.swipe_id = 0;
    msg.variables = [{ stat_data: statData }];
  }
  return msg;
}

export function renderWorldbook({
  statData = {},
  chat = [],
  localVars = {},
  localVarCache = null,
  chatMetadataVars = null,
  generateType = 'normal',
} = {}) {
  const { plot, update } = getCompiledTemplates();

  const resolveMsgVar = (key, opts = {}) => {
    const id = opts?.withMsg?.id;
    if (typeof id === 'number') {
      const msg = chat[id];
      if (!msg || !Array.isArray(msg.variables)) return opts?.defaults ?? null;
      const sid = typeof msg.swipe_id === 'number' && msg.swipe_id >= 0 ? msg.swipe_id : 0;
      const bag = msg.variables[sid] || msg.variables[0] || {};
      return Object.prototype.hasOwnProperty.call(bag, key) ? bag[key] : (opts?.defaults ?? null);
    }
    if (key === 'stat_data') return statData;
    return opts?.defaults ?? null;
  };

  const cachedLocal = localVarCache ?? localVars;
  const ctx = {
    generateType,
    SillyTavern: {
      chat,
      getContext: () => ({
        chat,
        ...(chatMetadataVars ? { chatMetadata: { variables: chatMetadataVars } } : {}),
      }),
    },
    getvar(key, opts = {}) {
      if (opts && opts.scope === 'local') {
        return Object.prototype.hasOwnProperty.call(localVars, key)
          ? localVars[key]
          : (opts.defaults ?? null);
      }
      if (opts && opts.scope === 'message') {
        return resolveMsgVar(key, opts);
      }
      if (key === 'stat_data') return statData;
      return opts?.defaults ?? null;
    },
    getMessageVar(key, opts = {}) {
      return resolveMsgVar(key, opts);
    },
    getLocalVar(key, opts = {}) {
      return Object.prototype.hasOwnProperty.call(cachedLocal, key)
        ? cachedLocal[key]
        : (opts?.defaults ?? null);
    },
  };

  return {
    plot: plot(ctx),
    update: update(ctx),
  };
}
