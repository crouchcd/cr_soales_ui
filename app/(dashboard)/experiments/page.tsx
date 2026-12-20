import PromptExperimentRunner from "@/components/prompt-experiment-runner";

// The API maps the caller's Cloudflare Access login email to an owner.
export default function ExperimentsPage() {
  return (
    <div className="grid gap-6">
      <header>
        <h1 className="soales-subheading mt-3 text-3xl tracking-[-0.02em] text-[#dae2fd] md:text-5xl">
          Prompt Experiment
        </h1>
        <p className="mt-4 max-w-2xl text-sm leading-6 text-[#ccc3d8] md:text-base">
          Test your own extraction-prompt manifest against the gold-standard papers. Your
          manifest is resolved automatically from your login -- nothing to upload.
        </p>
      </header>
      <PromptExperimentRunner />
    </div>
  );
}
