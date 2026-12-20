/**
 * Centralized Route Management for S1 Session Page
 * Defines all API endpoints and UI routes
 */
(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define([], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.SessionRoutes = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    function encode(str) {
        return encodeURIComponent(str);
    }

    const ROUTES = {
        // UI Routes
        MAIN: '/main',
        COMPLEXES: '/complexes',
        SESSION_RESULTS: (sessionId) => `/session/${encode(sessionId)}/results`,
        SESSION_TASK: (sessionId) => `/session/${encode(sessionId)}`,

        // API Endpoints
        API: {
            GET_TASK: (sessionId) => `/api/session/${encode(sessionId)}/task`,
            GET_HISTORY_TASK: (sessionId, queueIndex) => `/api/session/${encode(sessionId)}/history/${encode(queueIndex)}`,
            SAVE_UI_STATE: (sessionId) => `/api/session/${encode(sessionId)}/ui-state`,
            PAUSE: (sessionId) => `/api/session/${encode(sessionId)}/pause`,
            RESUME: (sessionId) => `/api/session/${encode(sessionId)}/resume`,
            SUBMIT_ANSWER: (sessionId) => `/api/session/${encode(sessionId)}/task/submit`,
            CHECK_STEP: (sessionId) => `/api/session/${encode(sessionId)}/task/check-step`,
            NEXT_TASK: (sessionId) => `/api/session/${encode(sessionId)}/task/next`,
            ITERATION_RESULTS: (sessionId) => `/api/session/${encode(sessionId)}/iteration-results`,
            FINAL_RESULTS: (sessionId) => `/api/session/${encode(sessionId)}/final-results`,
            CANCEL: (sessionId) => `/api/session/${encode(sessionId)}/cancel`,
            TASK_AUTHOR_NOTE: (moduleId, topicId, taskId) =>
                `/api/editor/task/${encode(moduleId)}/${encode(topicId)}/${encode(taskId)}/author-note`
        }
    };

    return ROUTES;
}));
