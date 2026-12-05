// Draft analytics adapter. No automatic loading, cookies or network calls.
// The caller must supply an explicit analytics-consent check and initialized transport.
export const COUNTER_ID = 114857157;
const goals = new Set(['order_success','request_success','add_to_cart','begin_checkout']);
const confirmed = new Set(['order_success','request_success']);

export function createAnalytics({allowed, getYm, getLayer, storage} = {}) {
  const sent = new Set();
  function enabled() {
    try { return allowed?.() === true; } catch { return false; }
  }
  function goal(name, reference, callback) {
    try {
      if (!enabled() || !goals.has(name)) return false;
      const ym = getYm?.();
      if (typeof ym !== 'function') return false;
      let key;
      if (confirmed.has(name)) {
        if (typeof reference !== 'string' || !/^[1-9][0-9]{0,19}$/.test(reference)) return false;
        key = 'derzhava.analytics.v1.' + name + '.' + reference;
        if (sent.has(key)) return false;
        try { if (storage?.getItem(key) === '1') return false; } catch {}
      }
      // Never transmit the internal reference, contacts, form payload or revenue.
      if (typeof callback === 'function') ym(COUNTER_ID, 'reachGoal', name, {}, callback);
      else ym(COUNTER_ID, 'reachGoal', name);
      if (key) {
        sent.add(key);
        try { storage?.setItem(key, '1'); } catch {}
      }
      return true;
    } catch { return false; }
  }
  function add(item, quantity = 1) {
    try {
      if (!enabled() || !item) return false;
      const id = String(item.sku ?? '');
      const price = Number(item.price);
      const variant = String(item.size ?? '').trim();
      if (!/^[0-9]{4,12}$/.test(id) || !Number.isSafeInteger(price) || price < 1 ||
          !Number.isInteger(quantity) || quantity < 1 || quantity > 100 ||
          !/^[0-9]{1,5}(?:[,.][0-9]{1,2})?\s*[×хx]\s*[0-9]{1,5}(?:[,.][0-9]{1,2})?\s*см$/iu.test(variant)) return false;
      const layer = getLayer?.();
      if (!Array.isArray(layer)) return false;
      layer.push({ecommerce:{currencyCode:'RUB',add:{products:[{id,price,quantity,variant}]}}});
      return true;
    } catch { return false; }
  }
  // A blocked or slow counter must never prevent a confirmed order from redirecting.
  function beforeNavigation(name, reference) {
    return new Promise(resolve => {
      let timer;
      const finish=()=>{clearTimeout(timer);resolve();};
      timer=setTimeout(finish,600);
      if(!goal(name,reference,finish))finish();
    });
  }
  return Object.freeze({goal,add,beforeNavigation});
}
