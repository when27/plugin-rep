// Host half of the `usage-popup` bundle plugin.
//
// Wires three feeds into one append-only collector:
//   * `llm/stream`      -> token usage records (single token source of truth)
//   * `session/event`   -> session tagging + server-tool event fees
//   * global `fetch`    -> include_usage on stream requests + wire tool fees
//
// and exposes them at `/usage-popup/api/{usage,health}`. Everything is
// best-effort: a missing service or a broken feed must never fail host load.
import { Collector, wrapLlmStream } from './host/collector.js';
import { createRouteHandler, ROUTE_PREFIX } from './host/route.js';
import { resolveRecordsPath, UsageStore } from './host/store.js';
import { createTransportStats, installFetchTransport } from './host/transport.js';
export const name = 'usage-popup';
function warn(ctx, message) {
    try {
        ctx?.logger?.warn?.(message);
    }
    catch {
        /* logging must never throw */
    }
}
function registerRoutes(ctx, handler, disposers, isDisposed) {
    const register = (webServer) => {
        try {
            if (isDisposed() || !webServer || typeof webServer.register !== 'function')
                return;
            const dispose = webServer.register({ kind: 'prefix', path: ROUTE_PREFIX, auth: 'required', handler });
            if (typeof dispose === 'function') {
                if (isDisposed())
                    dispose();
                else
                    disposers.push(dispose);
            }
        }
        catch {
            /* no web server on this surface */
        }
    };
    // Cordis 4.2 THROWS on `ctx.webServer` when the plugin did not declare it in
    // `inject` ("cannot get property ... without inject"). This module keeps
    // `webServer` optional so the collector still runs on web-server-less
    // surfaces, so it must reach the service only through a dynamic inject
    // child (declared there, waits for late activation) or `ctx.get`.
    if (typeof ctx?.inject === 'function') {
        try {
            const fiber = ctx.inject(['webServer'], (webCtx) => {
                register(serviceOf(webCtx));
            });
            if (typeof fiber === 'function')
                disposers.push(fiber);
            else if (fiber && typeof fiber.dispose === 'function')
                disposers.push(() => void fiber.dispose());
            return;
        }
        catch {
            /* no inject API: fall through to a plain lookup */
        }
    }
    register(typeof ctx?.get === 'function' ? safeGet(ctx) : undefined);
}
function safeGet(ctx) {
    try {
        return ctx.get('webServer');
    }
    catch {
        return undefined;
    }
}
function serviceOf(webCtx) {
    try {
        return webCtx?.webServer ?? safeGet(webCtx);
    }
    catch {
        return safeGet(webCtx);
    }
}
export function apply(ctx) {
    const disposers = [];
    let disposed = false;
    const disposeAll = () => {
        disposed = true;
        for (const dispose of disposers.splice(0)) {
            try {
                dispose();
            }
            catch {
                /* ignore */
            }
        }
    };
    try {
        const store = new UsageStore({ file: resolveRecordsPath() });
        store.load();
        const collector = new Collector(store);
        const transportStats = createTransportStats();
        const disposeTransport = installFetchTransport({
            stats: transportStats,
            onTools: (tool, sessionId) => {
                try {
                    collector.recordTool({
                        source: 'wire',
                        sessionId,
                        name: tool.name,
                        requests: tool.requests,
                        status: 200,
                    });
                }
                catch {
                    /* accounting must never break a response */
                }
            },
        });
        disposers.push(disposeTransport);
        if (typeof ctx?.on === 'function') {
            const offSession = ctx.on('session/event', (session, event) => {
                try {
                    collector.observeSession(session, event);
                }
                catch {
                    /* best effort */
                }
            }, { global: true });
            if (typeof offSession === 'function')
                disposers.push(offSession);
            const offStream = ctx.on('llm/stream', (options, next) => wrapLlmStream(collector, options, next), { global: true });
            if (typeof offStream === 'function')
                disposers.push(offStream);
        }
        const handler = createRouteHandler(() => ({
            store,
            startedAt: collector.startedAt,
            transport: transportStats,
        }));
        registerRoutes(ctx, handler, disposers, () => disposed);
        return disposeAll;
    }
    catch (error) {
        disposeAll();
        const message = error instanceof Error ? error.message : String(error);
        warn(ctx, `usage-popup host collector disabled: ${message}`);
        return undefined;
    }
}
// Keep the path helper exported for diagnostics without coupling to it.
export { resolveRecordsPath };
