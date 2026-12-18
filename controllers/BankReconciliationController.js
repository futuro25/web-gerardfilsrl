const { runReconciliation } = require("../services/bankReconciliation");
const { runAction, undoDecision, ActionError } = require("../services/bankReconciliationActions");

const self = {};

function requestUser(req) {
  const id = parseInt(req.headers["x-user-id"], 10);
  return {
    id: Number.isInteger(id) ? id : null,
    username: String(req.headers["x-username"] || "").slice(0, 100) || null,
  };
}

self.getReconciliation = async (req, res) => {
  try {
    res.json(await runReconciliation());
  } catch (e) {
    console.error("getReconciliation error:", e.message);
    res.json({ error: e.message });
  }
};

self.runAction = async (req, res) => {
  try {
    const result = await runAction(req.body || {}, requestUser(req));
    res.json({ id: result.decision?.id, ...result });
  } catch (e) {
    if (!(e instanceof ActionError)) console.error("reconciliation action error:", e.message);
    res.json({ error: e.message });
  }
};

self.undoDecision = async (req, res) => {
  try {
    res.json(await undoDecision(Number(req.params.id)));
  } catch (e) {
    if (!(e instanceof ActionError)) console.error("reconciliation undo error:", e.message);
    res.json({ error: e.message });
  }
};

module.exports = self;
