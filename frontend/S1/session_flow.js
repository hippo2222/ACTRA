(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require('./routes'));
  } else {
    root.SessionFlow = factory(root.SessionRoutes);
  }
})(typeof self !== "undefined" ? self : this, function (SessionRoutes) {
  "use strict";

  function buildSessionResultsUrl(sessionId) {
    const base = (SessionRoutes && SessionRoutes.SESSION_RESULTS)
      ? SessionRoutes.SESSION_RESULTS(sessionId)
      : `/session/${encodeURIComponent(sessionId)}/results`;
    try {
      if (typeof window !== "undefined" && window.location && window.location.search) {
        const params = new URLSearchParams(window.location.search);
        const returnTo = params.get("return_to");
        if (returnTo && typeof returnTo === "string" && returnTo.startsWith("/")) {
          const sep = base.includes("?") ? "&" : "?";
          return `${base}${sep}return_to=${encodeURIComponent(returnTo)}`;
        }
      }
    } catch (_) {
      // best-effort
    }
    return base;
  }

  function shouldRedirectToFinalResults(nextStatus, nextResponse) {
    if (nextStatus === 410) return true;
    if (!nextResponse || typeof nextResponse !== "object") return false;
    if (nextResponse.error === "iteration_completed" || nextResponse.has_next_iteration) return false;
    return nextResponse.error === "session_completed";
  }

  function handleNextTaskCompletion({
    sessionId,
    status,
    response,
    redirect,
  }) {
    if (!sessionId) {
      return { handled: false, reason: "missing_session_id" };
    }

    if (shouldRedirectToFinalResults(status, response)) {
      const url = buildSessionResultsUrl(sessionId);
      if (typeof redirect === "function") {
        redirect(url);
      }
      return { handled: true, action: "redirect_final_results", url };
    }

    return { handled: false };
  }

  return {
    buildSessionResultsUrl,
    shouldRedirectToFinalResults,
    handleNextTaskCompletion,
  };
});
