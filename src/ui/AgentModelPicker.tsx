import { useRef, useState, type ChangeEvent } from "react";
import { Brain, Check, ChevronDown, Layers, SlidersHorizontal, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { AgentModelSelection } from "../app/store";
import { getProviderForModel, llmModelCatalog, modelPricing, resolveModelAlias, type LlmProvider } from "../nodeagent/models/modelCatalog";

const AGENT_MODEL_PROVIDER_ORDER: LlmProvider[] = ["openrouter", "anthropic", "openai", "gemini", "xai", "nebius"];
const AGENT_MODEL_PROVIDER_LABELS: Record<LlmProvider, string> = {
  openrouter: "OpenRouter",
  anthropic: "Anthropic",
  openai: "OpenAI",
  gemini: "Google Gemini",
  xai: "xAI",
  nebius: "Nebius",
};
const MODEL_PROVIDER_MARKS: Record<LlmProvider, string> = { openrouter: "OR", anthropic: "A", openai: "OA", gemini: "G", xai: "X", nebius: "N" };

function modelDisplayName(id: string): string {
  const slug = id.split("/").at(-1) ?? id;
  return slug.replace(/:free$/i, "").replace(/(\d)-(\d)(?=$|-)/g, "$1.$2").split("-")
    .filter(Boolean).map(part => /^gpt$/i.test(part) ? "GPT" : part.charAt(0).toUpperCase() + part.slice(1)).join(" ");
}
type AgentModelPresetOption = {
  value: AgentModelSelection["mode"];
  label: string;
  badge: string;
  detail: string;
};
type SpecificModelChoice = {
  provider: LlmProvider;
  providerLabel: string;
  model: string;
  priceLabel: string;
  contextLabel: string;
  searchText: string;
};
const AGENT_MODEL_PRESETS: AgentModelPresetOption[] = [
  { value: "adaptive", label: "Adaptive", badge: "recommended", detail: "Server router chooses the best available NodeAgent route with fallbacks." },
  { value: "free", label: "Free", badge: "$0", detail: "Rotates across healthy $0 models; the final resolved model is shown and terminal failures stay actionable." },
  { value: "top_paid", label: "Top paid", badge: "best", detail: "Pins the strongest configured paid route for higher-recall work." },
  { value: "specific", label: "Specific model", badge: "pin", detail: "Pin one provider/model from the approved NodeAgent catalog." },
];

function compactContextWindow(tokens: number | undefined): string {
  if (!tokens || tokens <= 0) return "context n/a";
  if (tokens >= 1_000_000) return `${Math.round(tokens / 1_000_000)}M ctx`;
  if (tokens >= 1000) return `${Math.round(tokens / 1000)}k ctx`;
  return `${tokens} ctx`;
}

function modelPriceLabel(model: string): string {
  const pricing = modelPricing[model];
  if (!pricing) return "catalog";
  if (pricing.inputPer1M === 0 && pricing.outputPer1M === 0) return "free";
  return `$${pricing.inputPer1M.toLocaleString("en-US", { maximumFractionDigits: 3 })}/$${pricing.outputPer1M.toLocaleString("en-US", { maximumFractionDigits: 3 })}`;
}

function modelContextLabel(model: string): string {
  return compactContextWindow(modelPricing[model]?.contextWindow);
}

function modelProviderLabel(model: string, fallbackProvider?: LlmProvider): string {
  const provider = getProviderForModel(model) ?? fallbackProvider;
  return provider ? AGENT_MODEL_PROVIDER_LABELS[provider] : "Custom";
}

function agentModelTestId(model: string): string {
  return model.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "custom";
}

function normalizeModelSearch(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
}

export function AgentModelPicker({
  mode,
  modelPolicy,
  defaultModel,
  choices,
  onModeChange,
  onSpecificModelChange,
  focusComposer,
}: {
  mode: AgentModelSelection["mode"];
  modelPolicy: string;
  defaultModel: string;
  choices: SpecificModelChoice[];
  onModeChange: (mode: AgentModelSelection["mode"]) => void;
  onSpecificModelChange: (model: string) => void;
  focusComposer: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [provider, setProvider] = useState<LlmProvider | "all" | "favorites">("all");
  const [freeOnly, setFreeOnly] = useState(false);
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const value: unknown = JSON.parse(localStorage.getItem("noderoom:model-favorites:v1") ?? "[]");
      return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string").slice(0, 200) : [];
    } catch { return []; }
  });
  const favoriteKey = (choice: SpecificModelChoice) => `${choice.provider}:${choice.model}`;
  const selectFocus = useRef(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const listId = "agent-model-picker-list";
  const applyFavorites = (key: string) => {
    const next = favorites.includes(key) ? favorites.filter(item => item !== key) : [...favorites, key].slice(-200);
    setFavorites(next);
    try { localStorage.setItem("noderoom:model-favorites:v1", JSON.stringify(next)); } catch { /* storage is optional */ }
  };
  const selectedChoice = choices.find((choice) => choice.model === (modelPolicy || defaultModel));
  const selectedPreset = AGENT_MODEL_PRESETS.find((preset) => preset.value === mode) ?? AGENT_MODEL_PRESETS[0];
  const triggerLabel = mode === "specific" ? modelDisplayName(selectedChoice?.model || modelPolicy || "Specific model") : selectedPreset.label;
  const triggerBadge = mode === "specific" ? (selectedChoice?.priceLabel ?? "catalog") : selectedPreset.badge;
  const triggerDetail = mode === "specific"
    ? `${selectedChoice?.providerLabel ?? modelProviderLabel(modelPolicy)} · ${selectedChoice?.contextLabel ?? modelContextLabel(modelPolicy)}`
    : selectedPreset.detail;
  const providers = [...new Set(choices.map(choice => choice.provider))];
  const words = normalizeModelSearch(search).split(" ").filter(Boolean);
  const filteredChoices = choices.filter(choice =>
    (provider === "all" || (provider === "favorites" ? favorites.includes(favoriteKey(choice)) : provider === choice.provider)) &&
    (!freeOnly || choice.priceLabel === "free") && words.every(word => choice.searchText.includes(word)));
  const visiblePresets = provider === "all" && !freeOnly ? AGENT_MODEL_PRESETS.filter(preset =>
    preset.value !== "specific" && words.every(word => normalizeModelSearch(`${preset.label} ${preset.detail}`).includes(word))) : [];
  const closeAfterSelection = () => { selectFocus.current = true; setSearch(""); setOpen(false); };
  const choosePreset = (next: AgentModelSelection["mode"]) => {
    onModeChange(next);
    if (next === "specific" && !modelPolicy && defaultModel) onSpecificModelChange(defaultModel);
    if (next !== "specific") closeAfterSelection();
  };
  const chooseModel = (model: string) => {
    onModeChange("specific");
    onSpecificModelChange(model);
    closeAfterSelection();
  };

  return (
    <Popover open={open} onOpenChange={(next) => { if (next) { setSearch(""); setProvider("all"); setFreeOnly(false); } setOpen(next); }}>
      <div className="r-model-picker">
      {/* Compatibility hooks for existing proof scripts. The visible product UI is the trigger/popover below. */}
      <select
        className="r-model-compat"
        value={mode}
        onChange={(e: ChangeEvent<HTMLSelectElement>) => choosePreset(e.target.value as AgentModelSelection["mode"])}
        data-testid="chat-model-preset"
        data-compat-only="legacy-proof-hook"
        aria-hidden="true"
        tabIndex={-1}
      >
        {AGENT_MODEL_PRESETS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
      <input
        className="r-model-compat"
        value={modelPolicy || defaultModel}
        onChange={(e: ChangeEvent<HTMLInputElement>) => {
          onModeChange("specific");
          onSpecificModelChange(e.target.value);
        }}
        data-testid="chat-model-specific"
        data-compat-only="legacy-proof-hook"
        aria-hidden="true"
        tabIndex={-1}
      />
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="r-model-trigger"
            data-testid="chat-model-trigger"
            aria-label={`Select model. Current model: ${triggerLabel}`}
            title={triggerDetail}
          >
            <Brain size={13} />
            <span className="r-model-trigger-label">{triggerLabel}</span>
            <span className="r-model-trigger-badge">{triggerBadge}</span>
            <ChevronDown size={13} className="r-model-chevron" />
          </Button>
        </PopoverTrigger>
      </div>
      <PopoverContent
        className="r-model-popover"
        data-testid="chat-model-popover"
        aria-label="Choose a model"
        side="top"
        align="start"
        sideOffset={8}
        collisionPadding={8}
        avoidCollisions
        onOpenAutoFocus={(event) => { event.preventDefault(); searchRef.current?.focus(); }}
        onCloseAutoFocus={(event) => {
          if (!selectFocus.current) return;
          selectFocus.current = false; event.preventDefault(); focusComposer();
        }}
      >
        <Command className="r-model-command" shouldFilter={false} label="Choose a model" loop>
          <CommandInput
            ref={searchRef}
            value={search}
            onValueChange={setSearch}
            placeholder="Search models…"
            data-testid="chat-model-search"
            aria-label="Search models"
            trailing={<button type="button" className="r-model-filter" aria-label="Filter to free models" aria-pressed={freeOnly} title="Free models only" onClick={() => setFreeOnly(v => !v)}><SlidersHorizontal size={14} /></button>}
          />
          <div className="r-model-body">
            <nav className="r-model-providers" aria-label="Model providers">
              <button type="button" aria-label="All providers" title="All providers" aria-pressed={provider === "all"} onClick={() => setProvider("all")}><Layers size={16} /></button>
              <button type="button" aria-label="Favorites" title="Favorites" aria-pressed={provider === "favorites"} onClick={() => setProvider("favorites")}><Star size={16} /></button>
              {providers.map(item => (
                <button type="button" key={item} title={AGENT_MODEL_PROVIDER_LABELS[item]} aria-label={AGENT_MODEL_PROVIDER_LABELS[item]} aria-pressed={provider === item} onClick={() => setProvider(item)}>{MODEL_PROVIDER_MARKS[item]}</button>
              ))}
            </nav>
            <CommandList className="r-model-list" id={listId} aria-label="Available models">
              {!visiblePresets.length && !filteredChoices.length && <CommandEmpty className="r-model-empty">{provider === "favorites" && !search ? "No favorites yet" : "No matching models"}</CommandEmpty>}
              {visiblePresets.map((preset) => (
                <CommandItem key={preset.value} value={`route:${preset.value}`} className="r-model-option"
                  data-current={String(mode === preset.value)} data-testid={`chat-model-preset-${preset.value}`}
                  onSelect={() => choosePreset(preset.value)}>
                  <span className="r-model-option-main"><b>{preset.label}</b><small>{preset.detail}</small></span>
                  <span className="r-model-option-badges">{mode === preset.value && <Check size={14} />}<em>{preset.badge}</em></span>
                </CommandItem>
              ))}
              {filteredChoices.map((choice) => {
                const key = favoriteKey(choice);
                const current = mode === "specific" && (modelPolicy || defaultModel) === choice.model;
                const favorite = favorites.includes(key);
                return <div className="r-model-row" key={key}>
                  <CommandItem value={key} className="r-model-option" data-current={String(current)}
                    data-testid={`chat-model-option-${agentModelTestId(choice.model)}`} onSelect={() => chooseModel(choice.model)}>
                    <span className="r-model-option-main" title={choice.model}><b>{modelDisplayName(choice.model)}</b><small>{choice.providerLabel} · {choice.contextLabel}</small></span>
                    <span className="r-model-option-badges">{current && <Check size={14} />}<em data-free={String(choice.priceLabel === "free")}>{choice.priceLabel}</em></span>
                  </CommandItem>
                  <button type="button" className="r-model-favorite" aria-pressed={favorite} aria-label={`${favorite ? "Remove from favorites:" : "Add to favorites:"} ${choice.model}`} onClick={() => applyFavorites(key)}><Star size={13} fill={favorite ? "currentColor" : "none"} /></button>
                </div>;
              })}
            </CommandList>
          </div>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

const specificModelGroups = AGENT_MODEL_PROVIDER_ORDER
    .map((provider) => ({
      provider,
      label: AGENT_MODEL_PROVIDER_LABELS[provider],
      models: Array.from(new Set((llmModelCatalog[provider]?.agent ?? []).map((model) => resolveModelAlias(model.trim())))),
    }))
    .filter((group) => group.models.length > 0);
export const specificModelChoices: SpecificModelChoice[] = specificModelGroups.flatMap((group) =>
    group.models.map((model) => {
      const providerLabel = modelProviderLabel(model, group.provider);
      const priceLabel = modelPriceLabel(model);
      const contextLabel = modelContextLabel(model);
      return {
        provider: group.provider,
        providerLabel,
        model,
        priceLabel,
        contextLabel,
        searchText: normalizeModelSearch(`${model} ${providerLabel} ${priceLabel} ${contextLabel}`),
      };
    }));
export const defaultSpecificModel = specificModelGroups[0]?.models[0] ?? "";
