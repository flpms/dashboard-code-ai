<script>
  import Reading from '$lib/components/ui/reading.svelte';
  import Tile from '$lib/components/ui/tile.svelte';
  import {
    formatPercent,
    formatTokens,
    formatUsd,
    safeLink,
    shortModel,
    shortPath,
  } from '$lib/utils/format.js';

  /**
   * The wall of live tiles at the top: one reading per instrument, taken in at
   * a glance like the gauges in a cockpit. A tile keeps its instrument's tint
   * until it has something to say; failing tests, a known CVE or an alert
   * switch it to a signal tint. Props in, nothing out.
   *
   * @import { SessionModel, TokenUsage } from '$lib/types.js'
   * @type {{ model: SessionModel, cwd?: string|null }}
   */
  let { model, cwd = null } = $props();

  // Lights are white on tinted glass: lit means "up", hollow means "not".
  const CONTAINER_LIGHTS = Object.freeze({
    running: { light: 'bg-white', label: 'rodando' },
    stopped: { light: 'bg-white/30', label: 'parado' },
    failed: { light: 'bg-red-300 ring-2 ring-red-200/60', label: 'caiu' },
  });

  const SEVERITIES = Object.freeze([
    { key: 'critical', label: 'crítica' },
    { key: 'high', label: 'alta' },
    { key: 'moderate', label: 'média' },
    { key: 'low', label: 'baixa' },
  ]);

  // The worst severities get a solid mark, the rest a faint one.
  const SEVERITY_MARKS = Object.freeze({
    critical: 'bg-white',
    high: 'bg-white',
    moderate: 'bg-white/45',
    low: 'bg-white/25',
    info: 'bg-white/25',
  });

  /**
   * Grid placement. On a wide screen the wall is ten columns: tests and
   * security are the 2×2 anchors at each end, the rest fill between them.
   */
  const PLACEMENT = Object.freeze({
    tests: 'md:col-span-2 md:row-span-2',
    agents: 'md:col-span-2',
    containers: 'md:col-span-2',
    alerts: 'md:col-span-2 xl:col-span-1',
    security: 'md:col-span-2 md:row-span-2 xl:col-span-3',
    files: 'md:col-span-2 xl:col-span-3',
    resources: 'md:col-span-2',
    usage: 'md:col-span-4 xl:col-span-10',
  });

  // How the tokens split, in the order the API bills them.
  const USAGE_PARTS = Object.freeze([
    { key: 'input', label: 'entrada', of: (/** @type {TokenUsage} */ u) => u.input },
    { key: 'output', label: 'saída', of: (/** @type {TokenUsage} */ u) => u.output },
    {
      key: 'cacheWrite',
      label: 'cache gravado',
      of: (/** @type {TokenUsage} */ u) => u.cacheWrite5m + u.cacheWrite1h,
    },
    { key: 'cacheRead', label: 'cache lido', of: (/** @type {TokenUsage} */ u) => u.cacheRead },
  ]);

  // The context bar warns as the main agent nears its window: past 80% Claude
  // Code is close to compacting the conversation.
  const CONTEXT_LEVELS = Object.freeze([
    { below: 0.5, bar: 'bg-white/85' },
    { below: 0.8, bar: 'bg-amber-200' },
    { below: Infinity, bar: 'bg-red-300' },
  ]);

  const usage = $derived(model.usage);
  const contextRatio = $derived(
    usage.context?.window ? Math.min(1, usage.context.tokens / usage.context.window) : null
  );
  const contextBar = $derived(
    CONTEXT_LEVELS.find(level => (contextRatio ?? 0) < level.below) ?? CONTEXT_LEVELS[0]
  );

  /** @param {number|null} cost */
  const costLabel = cost => (cost === null ? 'sem preço' : `≈ ${formatUsd(cost)}`);

  const security = $derived(model.security);

  /** @returns {'neutral'|'security'|'warning'} */
  const securityTintOf = () => {
    if (!security?.total) return 'neutral';
    if (security.counts.critical || security.counts.high) return 'security';
    return 'warning';
  };

  const subagents = $derived(model.agents.filter(agent => agent.id !== 'main'));
  const running = $derived(model.containers.filter(c => c.state === 'running').length);
  const lastRun = $derived(model.tests.at(-1));
  const recentRuns = $derived(model.tests.slice(-10));
  const resources = $derived([
    ...model.resources.skills.map(item => ({ ...item, kind: 'skill' })),
    ...model.resources.mcp.map(item => ({ ...item, kind: 'mcp' })),
    ...model.resources.agentTypes.map(item => ({ ...item, kind: 'agente' })),
  ]);
  const highest = $derived(Math.max(1, ...recentRuns.map(run => run.passed + run.failed)));

  const testTint = $derived(lastRun?.failed ? 'critical' : 'tests');

  // The worst level present sets the tint; no alert at all stays quiet.
  const ALERT_TINTS = Object.freeze({ critical: 'critical', warning: 'alerts', none: 'neutral' });
  const alertLevel = $derived(
    /** @type {const} */ (['critical', 'warning']).find(level =>
      model.alerts.some(alert => alert.level === level)
    ) ?? 'none'
  );
</script>

<div
  class="grid grid-flow-row-dense grid-cols-1 gap-2 md:auto-rows-[200px] md:grid-cols-4 xl:grid-cols-10"
>
  <Tile label="Consumo" tint="usage" class={PLACEMENT.usage}>
    <div
      class="grid min-h-0 flex-1 grid-cols-1 gap-x-8 gap-y-3 md:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)]"
    >
      <div class="flex flex-col gap-1">
        <Reading value={formatTokens(usage.tokens)} unit="tokens" />
        <p class="text-[15px] leading-snug font-light">
          {usage.messages ? costLabel(usage.costUsd) : 'nada consumido ainda'}
          <span class="block text-[13px] opacity-70">
            {usage.messages
              ? `${usage.messages} resposta${usage.messages === 1 ? '' : 's'} · preço de API`
              : 'lido dos transcripts do Claude Code'}
          </span>
        </p>
        {#if usage.unpriced.length}
          <p class="text-[11.5px] opacity-70">sem preço: {usage.unpriced.join(', ')}</p>
        {/if}
      </div>

      <div class="flex min-w-0 flex-col gap-2">
        <ul class="grid grid-cols-2 gap-1 sm:grid-cols-4" aria-label="Tokens por tipo">
          {#each USAGE_PARTS as part (part.key)}
            <li class="bg-black/20 px-2 py-1.5 text-xs font-light">
              <span class="font-display block text-2xl font-extralight tabular-nums">
                {formatTokens(part.of(usage.total))}
              </span>
              {part.label}
            </li>
          {/each}
        </ul>
        {#if usage.context}
          <div class="flex flex-col gap-1 text-[12.5px]">
            <span class="flex justify-between gap-2">
              <span>contexto do agente principal</span>
              <span class="tabular-nums opacity-85">
                {formatTokens(usage.context.tokens)}
                {#if usage.context.window}
                  de {formatTokens(usage.context.window)} · {formatPercent(contextRatio)}
                {/if}
              </span>
            </span>
            {#if contextRatio !== null}
              <span
                class="h-1.5 w-full bg-white/15"
                role="meter"
                aria-label="Contexto usado"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(contextRatio * 100)}
              >
                <span
                  class={`block h-full ${contextBar.bar}`}
                  style={`width: ${contextRatio * 100}%`}
                ></span>
              </span>
            {/if}
          </div>
        {/if}
      </div>

      <div class="grid min-w-0 grid-cols-2 gap-x-4 text-[12.5px]">
        <ul class="flex min-w-0 flex-col gap-0.5" aria-label="Por agente">
          <li class="text-[11.5px] opacity-70">por agente</li>
          {#each usage.byAgent.slice(0, 4) as share (share.id)}
            <li class="flex min-w-0 items-center gap-2" title={costLabel(share.costUsd)}>
              <span class="truncate">{share.label}</span>
              <span class="ml-auto shrink-0 tabular-nums opacity-75"
                >{formatTokens(share.tokens)}</span
              >
            </li>
          {/each}
        </ul>
        <ul class="flex min-w-0 flex-col gap-0.5" aria-label="Por modelo">
          <li class="text-[11.5px] opacity-70">por modelo</li>
          {#each usage.byModel.slice(0, 4) as share (share.id)}
            <li
              class="flex min-w-0 items-center gap-2"
              title={`${formatTokens(share.tokens)} tokens`}
            >
              <span class="truncate">{shortModel(share.label)}</span>
              <span class="ml-auto shrink-0 tabular-nums opacity-75"
                >{costLabel(share.costUsd)}</span
              >
            </li>
          {/each}
        </ul>
      </div>
    </div>
  </Tile>

  <Tile label="Testes" tint={testTint} class={PLACEMENT.tests}>
    <Reading value={lastRun ? lastRun.passed : '—'} size="lg" />
    <p class="text-[15px] leading-snug font-light">
      {lastRun ? `passaram · ${lastRun.failed} falharam` : 'sem execução'}
      <span class="block text-[13px] opacity-70">
        {lastRun
          ? `${lastRun.runner} · ${model.tests.length} execuções`
          : 'nenhum runner detectado'}
      </span>
    </p>
    {#if recentRuns.length}
      <div
        class="mt-auto flex h-16 items-end gap-1.5"
        role="img"
        aria-label="Últimas execuções de teste"
      >
        {#each recentRuns as run, index (index)}
          <span
            class={run.failed ? 'w-5 bg-white/35' : 'w-5 bg-white/85'}
            style={`height: ${Math.max(15, ((run.passed + run.failed) / highest) * 100)}%`}
            title={`${run.passed} passaram, ${run.failed} falharam`}
          ></span>
        {/each}
      </div>
    {/if}
  </Tile>

  <Tile label="Agentes" tint="agents" class={PLACEMENT.agents}>
    <Reading
      value={model.activeAgents}
      unit={`ativo${model.activeAgents === 1 ? '' : 's'} de ${subagents.length}`}
    />
    <ul class="flex flex-col gap-0.5 text-[12.5px]">
      {#each subagents.slice(-3) as agent (agent.id)}
        <li class="flex min-w-0 items-center gap-2">
          <span
            class={agent.endMs === null
              ? 'h-1.5 w-1.5 shrink-0 bg-white'
              : 'h-1.5 w-1.5 shrink-0 bg-white/35'}
            aria-hidden="true"
          ></span>
          <span class="truncate">{agent.type}</span>
          <span class="ml-auto shrink-0 text-[11.5px] opacity-75">
            {agent.endMs === null ? 'rodando' : 'terminou'}
          </span>
        </li>
      {/each}
    </ul>
  </Tile>

  <Tile label="Containers" tint="containers" class={PLACEMENT.containers}>
    <Reading value={running} unit={`de pé · ${model.containers.length} vistos`} />
    <ul class="flex flex-col gap-0.5 text-[12.5px]">
      {#each model.containers.slice(0, 3) as container (container.id)}
        <li class="flex min-w-0 items-center gap-2">
          <span
            class={`h-1.5 w-1.5 shrink-0 ${CONTAINER_LIGHTS[container.state].light}`}
            aria-hidden="true"
          ></span>
          <span class="truncate" title={container.image}>{container.name}</span>
          <span class="ml-auto shrink-0 text-[11.5px] opacity-75">
            {CONTAINER_LIGHTS[container.state].label}
          </span>
        </li>
      {/each}
    </ul>
  </Tile>

  <Tile label="Alertas" tint={ALERT_TINTS[alertLevel]} class={PLACEMENT.alerts}>
    <Reading value={model.alerts.length} class="text-[44px]" />
    <ul class="flex min-h-0 flex-col gap-1 overflow-hidden text-[11.5px] leading-tight" role="list">
      {#each model.alerts.slice(0, 3) as alert, index (index)}
        <li class="line-clamp-3">{alert.message}</li>
      {/each}
    </ul>
  </Tile>

  <Tile label="Segurança" tint={securityTintOf()} class={PLACEMENT.security}>
    <Reading
      value={security ? security.total : '—'}
      unit={security ? `vulnerab. · ${security.tool} audit` : 'sem auditoria'}
    />
    {#if !security}
      <p class="text-[13px] font-light opacity-80">
        Precisa de um package-lock.json na pasta da sessão.
      </p>
    {/if}
    {#if security}
      <ul class="grid grid-cols-4 gap-1" aria-label="Por severidade">
        {#each SEVERITIES as level (level.key)}
          <li class="bg-black/20 px-2 py-1.5 text-xs font-light">
            <span class="font-display block text-3xl font-extralight tabular-nums">
              {security.counts[level.key] ?? 0}
            </span>
            {level.label}
          </li>
        {/each}
      </ul>
      <ul class="flex flex-col gap-1.5 overflow-hidden text-[13px]">
        {#each security.advisories.slice(0, 4) as advisory (advisory.url || advisory.title)}
          <li class="flex min-w-0 items-start gap-2">
            <span
              class={`mt-1.5 h-2 w-2 shrink-0 ${SEVERITY_MARKS[advisory.severity] ?? 'bg-white/25'}`}
              aria-hidden="true"
            ></span>
            <!-- An external advisory page, not an app route: resolve() does not apply. -->
            <!-- eslint-disable svelte/no-navigation-without-resolve -->
            <a
              href={safeLink(advisory.url)}
              target="_blank"
              rel="noreferrer"
              class="truncate hover:underline"
              title={advisory.title}>{advisory.package}: {advisory.title}</a
            >
            <!-- eslint-enable svelte/no-navigation-without-resolve -->
          </li>
        {/each}
      </ul>
    {/if}
  </Tile>

  <Tile label="Arquivos" tint="files" class={PLACEMENT.files}>
    <Reading value={model.filesChanged.length} unit={`alterados · ${model.filesRead} lidos`} />
    <ul class="flex flex-col gap-0.5 font-mono text-xs">
      {#each model.filesChanged.slice(0, 3) as file (file.path)}
        <li class="flex min-w-0 items-center gap-2" title={file.path}>
          <span class="truncate">{shortPath(file.path, cwd)}</span>
          <span class="ml-auto shrink-0 tabular-nums opacity-75">{file.changes}×</span>
        </li>
      {/each}
    </ul>
  </Tile>

  <Tile label="Recursos" tint="resources" class={PLACEMENT.resources}>
    <Reading value={resources.length} unit="em uso" />
    <ul class="flex min-h-0 flex-wrap gap-1 overflow-hidden text-[11.5px]">
      {#each resources as resource (`${resource.kind}:${resource.name}`)}
        <li class="bg-white/15 px-1.5 py-0.5">
          <span class="opacity-70">{resource.kind}</span>
          {resource.name} <span class="opacity-70">×{resource.count}</span>
        </li>
      {/each}
    </ul>
  </Tile>
</div>
