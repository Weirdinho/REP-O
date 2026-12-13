import React, { useEffect, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Copy,
  Download,
  Film,
  Info,
  Plus,
  RefreshCw,
  Save,
  Send,
  Sparkles,
  Trash2,
  Volume2,
} from 'lucide-react';
import { StickFigurePlayer, buildLottieCompatibleManifest } from '../../components/StickFigurePlayer';
import { useApp } from '../../context/AppContext';
import { apiRequest } from '../../utils/api';
import type {
  ContentCategory,
  ContentProject,
  ContentScene,
  ContentVideo,
  Exercise,
  FitnessExperience,
  MuscleGroup,
  PlatformSettings,
} from '../../types/repwise';

interface AdminAIStudioProps {
  projects: ContentProject[];
  setProjects: React.Dispatch<React.SetStateAction<ContentProject[]>>;
  exercises: Exercise[];
  integrations: PlatformSettings['integrations'];
  onPublished: (video: ContentVideo) => void;
}

const CATEGORIES: ContentCategory[] = [
  'Exercise tutorials',
  'Gym mistakes',
  'Muscle-building tips',
  'Home workouts',
  'Beginner guides',
  'Training techniques',
  'Workout challenges',
];

const MUSCLES: MuscleGroup[] = [
  'Chest',
  'Back',
  'Shoulders',
  'Biceps',
  'Triceps',
  'Forearms',
  'Abs & Core',
  'Quadriceps',
  'Hamstrings',
  'Glutes',
  'Calves',
  'Full Body',
];

export const AdminAIStudio: React.FC<AdminAIStudioProps> = ({
  projects,
  setProjects,
  exercises,
  integrations,
  onPublished,
}) => {
  const { notify } = useApp();
  const [selectedId, setSelectedId] = useState<string>(projects[0]?.id ?? 'new');
  const [activeStep, setActiveStep] = useState<1 | 2 | 3 | 4 | 5 | 6>(1);

  const [form, setForm] = useState<ContentProject>(() => {
    if (projects[0]) return projects[0];
    return createEmptyProject(exercises);
  });

  const [generating, setGenerating] = useState(false);
  const [regenIdx, setRegenIdx] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [aiStatusMsg, setAiStatusMsg] = useState<string | null>(null);
  const [previewSceneIdx, setPreviewSceneIdx] = useState(0);
  const [timelineProgress, setTimelineProgress] = useState<number>(0);
  const [autoPreviewPlaying, setAutoPreviewPlaying] = useState(false);

  useEffect(() => {
    if (selectedId === 'new') {
      setForm(createEmptyProject(exercises));
      setPreviewSceneIdx(0);
    } else {
      const found = projects.find((p) => p.id === selectedId);
      if (found) {
        setForm(found);
        setPreviewSceneIdx(0);
      }
    }
  }, [selectedId, projects, exercises]);

  useEffect(() => {
    if (!autoPreviewPlaying || form.scenes.length === 0) return;
    const id = setInterval(() => {
      setTimelineProgress((prev) => {
        const next = (prev + 0.02) % 1;
        const idx = Math.min(form.scenes.length - 1, Math.floor(next * form.scenes.length));
        setPreviewSceneIdx(idx);
        return next;
      });
    }, 80);
    return () => clearInterval(id);
  }, [autoPreviewPlaying, form.scenes.length]);

  const handleGenerateScriptAndScenes = async () => {
    if (!form.topic.trim()) {
      notify('Enter an exercise or topic in Step 1 first.', 'error');
      return;
    }
    setAiStatusMsg(null);
    setGenerating(true);
    try {
      const res = await apiRequest<{
        title: string;
        script: ContentProject['script'];
        scenes: ContentScene[];
      }>('/api/ai/studio/script', {
        method: 'POST',
        adminAuth: true,
        body: JSON.stringify({
          topic: form.topic,
          targetAudience: form.targetAudience,
          targetMuscleGroup: form.targetMuscleGroup,
          durationSec: form.durationSec,
          category: form.category,
          language: form.language,
          objective: form.objective,
          cta: form.cta,
        }),
      });
      setForm((prev) => ({
        ...prev,
        title: res.title || prev.title,
        script: res.script,
        scenes: res.scenes,
      }));
      setActiveStep(2);
      notify('AI script and stick-figure scenes generated.', 'success');
    } catch (err) {
      setAiStatusMsg(err instanceof Error ? err.message : 'AI script generation unavailable.');
    } finally {
      setGenerating(false);
    }
  };

  const handleLoadManualBlueprint = () => {
    const matchedEx =
      exercises.find((e) => e.muscleGroup === form.targetMuscleGroup) || exercises[0];
    const perScene = Math.max(4, Math.round(form.durationSec / 3));
    const draftScenes: ContentScene[] = [
      {
        sceneNumber: 1,
        narration: `${form.topic || matchedEx.name}: nail your starting stance before adding weight.`,
        onScreenText: 'SETUP & BRACE',
        poseLabel: matchedEx.poses[0]?.label ?? 'Starting Position',
        exerciseId: matchedEx.id,
        animationInstructions: 'Show setup posture with lime joint markers.',
        durationSec: perScene,
        transition: 'Cut',
        captionTiming: `00:00 - 00:${String(perScene).padStart(2, '0')}`,
      },
      {
        sceneNumber: 2,
        narration: matchedEx.correctTechnique[0] || 'Control the eccentric descent smoothly.',
        onScreenText: 'CONTROL THE TEMPO',
        poseLabel: matchedEx.poses[1]?.label ?? 'Mid Range',
        exerciseId: matchedEx.id,
        animationInstructions: 'Highlight target muscle zone and movement path arrow.',
        durationSec: perScene,
        transition: 'Crossfade',
        captionTiming: `00:${String(perScene).padStart(2, '0')} - 00:${String(perScene * 2).padStart(2, '0')}`,
      },
      {
        sceneNumber: 3,
        narration: form.cta || 'Save this form drill and track your sets inside REPWISE.',
        onScreenText: 'LOG IN REPWISE',
        poseLabel: matchedEx.poses[2]?.label ?? 'Lockout',
        exerciseId: matchedEx.id,
        animationInstructions: 'Clean concentric lockout with CTA badge.',
        durationSec: perScene,
        transition: 'Slide Up',
        captionTiming: `00:${String(perScene * 2).padStart(2, '0')} - 00:${String(perScene * 3).padStart(2, '0')}`,
      },
    ];
    setForm((prev) => ({
      ...prev,
      title: prev.title === 'New Studio Short' ? form.topic || `${matchedEx.name} Breakdown` : prev.title,
      script: {
        hook: `Stop guessing your form on ${form.topic || matchedEx.name}.`,
        intro: `Here is the clean 3-cue visual breakdown for ${form.targetAudience.toLowerCase()} athletes.`,
        explanation: matchedEx.startingPosition,
        steps: matchedEx.movementSequence,
        tips: matchedEx.correctTechnique,
        mistakes: matchedEx.commonMistakes,
        closing: 'Clean reps build long-term strength safely.',
        ctaLine: form.cta,
      },
      scenes: draftScenes,
    }));
    setAiStatusMsg(null);
    setActiveStep(2);
    notify('Structured script & stick-figure scenes drafted for editing.', 'info');
  };

  const handleRegenerateScene = async (idx: number) => {
    const target = form.scenes[idx];
    if (!target) return;
    setRegenIdx(idx);
    try {
      const res = await apiRequest<{ scene: ContentScene }>('/api/ai/studio/regenerate-scene', {
        method: 'POST',
        adminAuth: true,
        body: JSON.stringify({ projectTitle: form.title, scene: target }),
      });
      setForm((prev) => ({
        ...prev,
        scenes: prev.scenes.map((s, i) => (i === idx ? res.scene : s)),
      }));
      notify(`Scene ${target.sceneNumber} regenerated.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Scene regeneration requires Gemini API.', 'error');
    } finally {
      setRegenIdx(null);
    }
  };

  const saveProject = async (overrideStatus?: ContentProject['status']) => {
    setSaving(true);
    try {
      const payload: ContentProject = {
        ...form,
        status: overrideStatus ?? form.status,
      };
      const res = await apiRequest<{ project: ContentProject }>('/api/admin/projects', {
        method: 'POST',
        adminAuth: true,
        body: JSON.stringify(payload),
      });
      setProjects((prev) => {
        const filtered = prev.filter((p) => p.id !== res.project.id);
        return [res.project, ...filtered];
      });
      setForm(res.project);
      setSelectedId(res.project.id);
      notify(`Project saved (${res.project.status}).`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not save project.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async () => {
    const dup: ContentProject = {
      ...form,
      id: `proj-${Date.now().toString(36)}`,
      title: `${form.title} (Copy)`,
      status: 'Draft',
    };
    const res = await apiRequest<{ project: ContentProject }>('/api/admin/projects', {
      method: 'POST',
      adminAuth: true,
      body: JSON.stringify(dup),
    });
    setProjects((prev) => [res.project, ...prev]);
    setSelectedId(res.project.id);
    notify('Project duplicated as new draft.', 'success');
  };

  const handlePublish = async () => {
    setPublishing(true);
    try {
      // Save latest edits first
      const saved = await apiRequest<{ project: ContentProject }>('/api/admin/projects', {
        method: 'POST',
        adminAuth: true,
        body: JSON.stringify(form),
      });
      const pub = await apiRequest<{ project: ContentProject; video: ContentVideo }>(
        `/api/admin/projects/${saved.project.id}/publish`,
        { method: 'POST', adminAuth: true }
      );
      setProjects((prev) => {
        const filtered = prev.filter((p) => p.id !== pub.project.id);
        return [pub.project, ...filtered];
      });
      setForm(pub.project);
      setSelectedId(pub.project.id);
      onPublished(pub.video);
      notify('Published to REPWISE Explore vertical feed.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Publish failed.', 'error');
    } finally {
      setPublishing(false);
    }
  };

  const handleDeleteProject = async (id: string) => {
    try {
      await apiRequest(`/api/admin/projects/${id}`, { method: 'DELETE', adminAuth: true });
      const remaining = projects.filter((p) => p.id !== id);
      setProjects(remaining);
      setSelectedId(remaining[0]?.id ?? 'new');
      notify('Project deleted.', 'info');
    } catch {
      notify('Failed to delete project.', 'error');
    }
  };

  const handleExportScenePackage = () => {
    const activeEx =
      exercises.find((e) => e.id === form.scenes[previewSceneIdx]?.exerciseId) || exercises[0];
    const exportPayload = {
      format: 'REPWISE_9_16_RENDER_SPEC',
      resolution: { width: 1080, height: 1920, fps: 60 },
      projectTitle: form.title,
      voiceStyle: form.voiceStyle,
      soundEffects: form.soundEffects,
      scenes: form.scenes,
      lottieRig: activeEx ? buildLottieCompatibleManifest(activeEx) : null,
    };
    const blob = new Blob([JSON.stringify(exportPayload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${form.id || 'repwise-short'}-1080x1920-spec.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Exported 1080×1920 Lottie-compatible scene manifest JSON.', 'success');
  };

  const currentScene = form.scenes[previewSceneIdx] ?? form.scenes[0];
  const currentExercise =
    exercises.find((e) => e.id === currentScene?.exerciseId) ||
    exercises.find((e) => e.muscleGroup === form.targetMuscleGroup) ||
    exercises[0];

  return (
    <div className="space-y-6">
      {/* Studio Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#929B94]">
            9:16 Stick-Figure Video Pipeline · 1080 × 1920 Target Spec
          </p>
          <h1 className="font-display text-2xl font-bold">AI Content Generation Studio</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setSelectedId('new');
              setActiveStep(1);
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/12 px-3.5 text-xs font-semibold hover:bg-white/5"
          >
            <Plus className="h-4 w-4" />
            <span>New Project</span>
          </button>
          <button
            type="button"
            onClick={() => saveProject()}
            disabled={saving}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/12 px-3.5 text-xs font-semibold hover:bg-white/5"
          >
            <Save className="h-4 w-4" />
            <span>{saving ? 'Saving...' : 'Save Draft'}</span>
          </button>
          <button
            type="button"
            onClick={handlePublish}
            disabled={publishing || form.scenes.length === 0}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#B7F36B] px-4 text-xs font-semibold text-[#0B0D0C] disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            <span>{publishing ? 'Publishing...' : 'Publish to Explore'}</span>
          </button>
        </div>
      </div>

      {/* Project Selector Strip */}
      <div className="flex flex-wrap items-center gap-2">
        {projects.map((p) => (
          <div
            key={p.id}
            className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs transition ${
              selectedId === p.id
                ? 'border-[#B7F36B] bg-[#B7F36B]/15 text-[#B7F36B] font-semibold'
                : 'border-white/10 bg-[#151917] text-[#929B94]'
            }`}
          >
            <button type="button" onClick={() => setSelectedId(p.id)} className="text-left">
              {p.title} · {p.status}
            </button>
            <button
              type="button"
              onClick={() => handleDeleteProject(p.id)}
              aria-label={`Delete project ${p.title}`}
              className="opacity-60 hover:opacity-100 hover:text-red-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>

      {/* Workflow Step Tabs */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 rounded-xl border border-white/10 bg-[#151917] p-1.5">
        {([
          [1, '1. Input'],
          [2, '2. Script'],
          [3, '3. Scenes'],
          [4, '4. Rig'],
          [5, '5. Voice'],
          [6, '6. Export'],
        ] as const).map(([num, lbl]) => (
          <button
            key={num}
            type="button"
            onClick={() => setActiveStep(num)}
            className={`min-h-[38px] rounded-lg px-2 text-xs font-semibold transition ${
              activeStep === num ? 'bg-[#B7F36B] text-[#0B0D0C]' : 'text-[#929B94] hover:text-[#F4F6F2]'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-12 items-start">
        {/* Left: Active Workflow Step Workspace */}
        <div className="lg:col-span-7 rounded-2xl border border-white/10 bg-[#151917] p-6 space-y-5">
          {aiStatusMsg && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200 flex items-start gap-2">
              <Info className="h-4 w-4 shrink-0 mt-0.5 text-amber-400" />
              <div className="space-y-1.5">
                <p>{aiStatusMsg}</p>
                <button
                  type="button"
                  onClick={handleLoadManualBlueprint}
                  className="font-semibold text-[#B7F36B] hover:underline"
                >
                  Draft manual scene template instead →
                </button>
              </div>
            </div>
          )}

          {activeStep === 1 && (
            <div className="space-y-4">
              <h2 className="font-display text-lg font-bold">Step 1 — Content Input Brief</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2 space-y-1">
                  <label htmlFor="st-title" className="text-xs text-[#929B94]">
                    Project Title
                  </label>
                  <input
                    id="st-title"
                    type="text"
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    className="w-full rounded-xl border border-white/12 bg-transparent px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div className="sm:col-span-2 space-y-1">
                  <label htmlFor="st-topic" className="text-xs text-[#929B94]">
                    Exercise or Educational Topic *
                  </label>
                  <input
                    id="st-topic"
                    type="text"
                    value={form.topic}
                    onChange={(e) => setForm({ ...form, topic: e.target.value })}
                    placeholder="e.g., How to keep your spine neutral on Romanian Deadlifts"
                    className="w-full rounded-xl border border-white/12 bg-transparent px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="st-muscle" className="text-xs text-[#929B94]">
                    Target Muscle Group
                  </label>
                  <select
                    id="st-muscle"
                    value={form.targetMuscleGroup}
                    onChange={(e) => setForm({ ...form, targetMuscleGroup: e.target.value as MuscleGroup })}
                    className="w-full rounded-xl border border-white/12 bg-[#101311] px-3 py-2.5 text-sm"
                  >
                    {MUSCLES.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="st-cat" className="text-xs text-[#929B94]">
                    Content Category
                  </label>
                  <select
                    id="st-cat"
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value as ContentCategory })}
                    className="w-full rounded-xl border border-white/12 bg-[#101311] px-3 py-2.5 text-sm"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="st-aud" className="text-xs text-[#929B94]">
                    Target Audience
                  </label>
                  <select
                    id="st-aud"
                    value={form.targetAudience}
                    onChange={(e) =>
                      setForm({ ...form, targetAudience: e.target.value as FitnessExperience | 'All Levels' })
                    }
                    className="w-full rounded-xl border border-white/12 bg-[#101311] px-3 py-2.5 text-sm"
                  >
                    <option value="Beginner">Beginner</option>
                    <option value="Intermediate">Intermediate</option>
                    <option value="Advanced">Advanced</option>
                    <option value="All Levels">All Levels</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="st-dur" className="text-xs text-[#929B94]">
                    Duration (15–60s) & Language
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      id="st-dur"
                      type="number"
                      min={15}
                      max={60}
                      value={form.durationSec}
                      onChange={(e) => setForm({ ...form, durationSec: Number(e.target.value) })}
                      className="rounded-xl border border-white/12 bg-transparent px-3 py-2.5 font-mono-tabular text-sm"
                    />
                    <input
                      type="text"
                      aria-label="Language"
                      value={form.language}
                      onChange={(e) => setForm({ ...form, language: e.target.value })}
                      className="rounded-xl border border-white/12 bg-transparent px-3 py-2.5 text-sm"
                    />
                  </div>
                </div>
                <div className="sm:col-span-2 space-y-1">
                  <label htmlFor="st-obj" className="text-xs text-[#929B94]">
                    Educational Objective
                  </label>
                  <input
                    id="st-obj"
                    type="text"
                    value={form.objective}
                    onChange={(e) => setForm({ ...form, objective: e.target.value })}
                    className="w-full rounded-xl border border-white/12 bg-transparent px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div className="sm:col-span-2 space-y-1">
                  <label htmlFor="st-cta" className="text-xs text-[#929B94]">
                    Call to Action
                  </label>
                  <input
                    id="st-cta"
                    type="text"
                    value={form.cta}
                    onChange={(e) => setForm({ ...form, cta: e.target.value })}
                    className="w-full rounded-xl border border-white/12 bg-transparent px-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleGenerateScriptAndScenes}
                  disabled={generating}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#B7F36B] px-5 text-xs font-semibold text-[#0B0D0C]"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>
                    {generating
                      ? 'Generating Script & Scenes...'
                      : integrations.geminiConfigured
                      ? 'Generate AI Script & Scenes'
                      : 'Generate AI Script (Requires Key)'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleLoadManualBlueprint}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/15 px-4 text-xs font-semibold"
                >
                  <span>Build Manual Scene Draft</span>
                </button>
              </div>
            </div>
          )}

          {activeStep === 2 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold">Step 2 — AI Script Editor</h2>
                <button
                  type="button"
                  onClick={() => setActiveStep(3)}
                  className="text-xs font-semibold text-[#B7F36B] hover:underline"
                >
                  Proceed to Scenes →
                </button>
              </div>
              <div className="space-y-3">
                <div>
                  <label className="text-xs text-[#929B94]">Opening Hook</label>
                  <input
                    type="text"
                    value={form.script.hook}
                    onChange={(e) => setForm({ ...form, script: { ...form.script, hook: e.target.value } })}
                    className="mt-1 w-full rounded-xl border border-white/12 bg-transparent px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs text-[#929B94]">Introduction</label>
                  <textarea
                    rows={2}
                    value={form.script.intro}
                    onChange={(e) => setForm({ ...form, script: { ...form.script, intro: e.target.value } })}
                    className="mt-1 w-full rounded-xl border border-white/12 bg-transparent p-3 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs text-[#929B94]">Core Biomechanical Explanation</label>
                  <textarea
                    rows={3}
                    value={form.script.explanation}
                    onChange={(e) => setForm({ ...form, script: { ...form.script, explanation: e.target.value } })}
                    className="mt-1 w-full rounded-xl border border-white/12 bg-transparent p-3 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs text-[#929B94]">Closing & REPWISE CTA</label>
                  <input
                    type="text"
                    value={form.script.ctaLine}
                    onChange={(e) => setForm({ ...form, script: { ...form.script, ctaLine: e.target.value } })}
                    className="mt-1 w-full rounded-xl border border-white/12 bg-transparent px-3 py-2 text-sm"
                  />
                </div>
              </div>
            </div>
          )}

          {activeStep === 3 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold">Step 3 — Scene Breakdown Editor</h2>
                <button
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      scenes: [
                        ...prev.scenes,
                        {
                          sceneNumber: prev.scenes.length + 1,
                          narration: 'New coaching cue.',
                          onScreenText: 'FORM CHECK',
                          poseLabel: 'Setup',
                          exerciseId: currentExercise?.id,
                          animationInstructions: 'Show clean movement path.',
                          durationSec: 6,
                          transition: 'Crossfade',
                          captionTiming: '00:00 - 00:06',
                        },
                      ],
                    }))
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-semibold"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Scene</span>
                </button>
              </div>

              <div className="space-y-3">
                {form.scenes.map((sc, idx) => (
                  <div
                    key={sc.sceneNumber}
                    className={`rounded-xl border p-4 space-y-3 ${
                      previewSceneIdx === idx ? 'border-[#B7F36B] bg-white/3' : 'border-white/10'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setPreviewSceneIdx(idx)}
                        className="font-display text-sm font-bold text-[#B7F36B]"
                      >
                        Scene {sc.sceneNumber} · {sc.durationSec}s
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRegenerateScene(idx)}
                        disabled={regenIdx === idx}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1 text-[11px] font-semibold"
                      >
                        <RefreshCw className={`h-3 w-3 ${regenIdx === idx ? 'animate-spin' : ''}`} />
                        <span>Regenerate Scene</span>
                      </button>
                    </div>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <input
                        type="text"
                        value={sc.onScreenText}
                        aria-label={`Scene ${sc.sceneNumber} overlay text`}
                        onChange={(e) => {
                          const next = [...form.scenes];
                          next[idx] = { ...sc, onScreenText: e.target.value };
                          setForm({ ...form, scenes: next });
                        }}
                        className="rounded-lg border border-white/12 bg-transparent px-3 py-1.5 text-xs font-semibold"
                        placeholder="On-screen headline"
                      />
                      <select
                        aria-label={`Scene ${sc.sceneNumber} stick-figure exercise`}
                        value={sc.exerciseId || ''}
                        onChange={(e) => {
                          const next = [...form.scenes];
                          next[idx] = { ...sc, exerciseId: e.target.value };
                          setForm({ ...form, scenes: next });
                        }}
                        className="rounded-lg border border-white/12 bg-[#101311] px-3 py-1.5 text-xs"
                      >
                        {exercises.map((ex) => (
                          <option key={ex.id} value={ex.id}>
                            Rig: {ex.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <textarea
                      rows={2}
                      value={sc.narration}
                      aria-label={`Scene ${sc.sceneNumber} narration`}
                      onChange={(e) => {
                        const next = [...form.scenes];
                        next[idx] = { ...sc, narration: e.target.value };
                        setForm({ ...form, scenes: next });
                      }}
                      className="w-full rounded-lg border border-white/12 bg-transparent p-2.5 text-xs"
                    />
                    <div className="flex flex-wrap items-center gap-3 text-xs text-[#929B94]">
                      <label className="flex items-center gap-1.5">
                        Duration(s)
                        <input
                          type="number"
                          min={2}
                          max={25}
                          value={sc.durationSec}
                          onChange={(e) => {
                            const next = [...form.scenes];
                            next[idx] = { ...sc, durationSec: Number(e.target.value) };
                            setForm({ ...form, scenes: next });
                          }}
                          className="w-14 rounded border border-white/12 bg-transparent px-2 py-1 font-mono-tabular"
                        />
                      </label>
                      <label className="flex items-center gap-1.5">
                        Transition
                        <select
                          value={sc.transition}
                          onChange={(e) => {
                            const next = [...form.scenes];
                            next[idx] = { ...sc, transition: e.target.value as ContentScene['transition'] };
                            setForm({ ...form, scenes: next });
                          }}
                          className="rounded border border-white/12 bg-[#101311] px-2 py-1"
                        >
                          <option value="Cut">Cut</option>
                          <option value="Crossfade">Crossfade</option>
                          <option value="Slide Up">Slide Up</option>
                          <option value="Zoom In">Zoom In</option>
                        </select>
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeStep === 4 && (
            <div className="space-y-4">
              <h2 className="font-display text-lg font-bold">Step 4 — Stick-Figure Rig & Keyframes</h2>
              <p className="text-xs text-[#929B94]">
                Every scene binds directly to REPWISE vector joint geometry, muscle highlight rings, and Lottie-compatible JSON keyframes.
              </p>
              {currentExercise && (
                <div className="rounded-xl border border-white/10 p-4 space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[#929B94]">Active Rig:</span>
                    <span className="font-semibold text-[#B7F36B]">{currentExercise.name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#929B94]">Highlighted Zones:</span>
                    <span>{currentExercise.highlightZones.join(', ')}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#929B94]">Keyframes:</span>
                    <span className="font-mono-tabular">{currentExercise.poses.length} biomechanical poses</span>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeStep === 5 && (
            <div className="space-y-4">
              <h2 className="font-display text-lg font-bold flex items-center gap-2">
                <Volume2 className="h-5 w-5 text-[#B7F36B]" />
                <span>Step 5 — Voice Narration & Captions</span>
              </h2>
              <div className="rounded-xl border border-white/10 bg-[#101311] p-3.5 text-xs text-[#929B94]">
                {integrations.ttsConfigured
                  ? 'External TTS audio synthesis is connected and active.'
                  : 'External TTS synthesis requires TTS_API_KEY in environment configuration. Subtitle timing and voice profile metadata are saved cleanly for connected rendering.'}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor="st-voice" className="text-xs text-[#929B94]">
                    Voice Style Profile
                  </label>
                  <select
                    id="st-voice"
                    value={form.voiceStyle}
                    onChange={(e) =>
                      setForm({ ...form, voiceStyle: e.target.value as ContentProject['voiceStyle'] })
                    }
                    className="w-full rounded-xl border border-white/12 bg-[#101311] px-3 py-2.5 text-sm"
                  >
                    <option value="Coach Energetic">Coach Energetic</option>
                    <option value="Calm Technical">Calm Technical</option>
                    <option value="Studio Narrative">Studio Narrative</option>
                    <option value="High-Impact Short">High-Impact Short</option>
                  </select>
                </div>
                <div className="flex items-end">
                  <label className="flex items-center gap-2.5 rounded-xl border border-white/12 px-4 py-2.5 text-xs font-medium cursor-pointer w-full">
                    <input
                      type="checkbox"
                      checked={form.soundEffects}
                      onChange={(e) => setForm({ ...form, soundEffects: e.target.checked })}
                      className="accent-[#B7F36B]"
                    />
                    <span>Include subtle rep-transition sound cues</span>
                  </label>
                </div>
              </div>
            </div>
          )}

          {activeStep === 6 && (
            <div className="space-y-5">
              <h2 className="font-display text-lg font-bold flex items-center gap-2">
                <Film className="h-5 w-5 text-[#B7F36B]" />
                <span>Step 6 & 7 — Export & Content Management</span>
              </h2>

              <div className="rounded-xl border border-white/10 bg-[#101311] p-4 text-xs text-[#929B94] space-y-1">
                <p className="font-semibold text-[#F4F6F2]">Rendering & Social Publishing Status</p>
                <p>
                  {integrations.videoRendererConfigured
                    ? 'External MP4/FFmpeg renderer connected.'
                    : 'Server-side MP4 video rendering requires VIDEO_RENDERER_URL. You can export the complete 1080×1920 Lottie/SVG scene package JSON now or publish directly to the REPWISE Explore feed.'}
                </p>
              </div>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={handleExportScenePackage}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#B7F36B] px-4 text-xs font-semibold text-[#0B0D0C]"
                >
                  <Download className="h-4 w-4" />
                  <span>Export 1080×1920 Scene JSON</span>
                </button>
                <button
                  type="button"
                  onClick={handleDuplicate}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-white/15 px-4 text-xs font-semibold"
                >
                  <Copy className="h-4 w-4" />
                  <span>Duplicate</span>
                </button>
                <button
                  type="button"
                  onClick={() => saveProject('Approved')}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-white/15 px-4 text-xs font-semibold"
                >
                  <CheckCircle2 className="h-4 w-4 text-[#B7F36B]" />
                  <span>Approve</span>
                </button>
                <button
                  type="button"
                  onClick={() => saveProject('Archived')}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-white/15 px-4 text-xs font-semibold text-[#929B94]"
                >
                  <Archive className="h-4 w-4" />
                  <span>Archive</span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-white/10">
                <div>
                  <p className="text-[11px] text-[#929B94]">Views</p>
                  <p className="font-mono-tabular text-lg font-bold">{form.analytics.views.toLocaleString()}</p>
                </div>
                <div>
                  <p className="text-[11px] text-[#929B94]">Engagement</p>
                  <p className="font-mono-tabular text-lg font-bold">{form.analytics.engagementRate}%</p>
                </div>
                <div>
                  <p className="text-[11px] text-[#929B94]">Completion</p>
                  <p className="font-mono-tabular text-lg font-bold">{form.analytics.completionRate}%</p>
                </div>
                <div>
                  <p className="text-[11px] text-[#929B94]">App Signups</p>
                  <p className="font-mono-tabular text-lg font-bold text-[#B7F36B]">{form.analytics.conversions}</p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right: Live 9:16 1080x1920 Vertical Preview Stage */}
        <div className="lg:col-span-5 flex flex-col items-center space-y-3">
          <div className="w-full max-w-[330px] space-y-3">
            <div className="flex items-center justify-between text-xs text-[#929B94]">
              <span>9:16 Preview (1080 × 1920)</span>
              <button
                type="button"
                onClick={() => setAutoPreviewPlaying((p) => !p)}
                className="font-semibold text-[#B7F36B] hover:underline"
              >
                {autoPreviewPlaying ? 'Stop Timeline' : 'Play Full Timeline'}
              </button>
            </div>

            {currentExercise && (
              <StickFigurePlayer
                exercise={currentExercise}
                aspect="vertical"
                overlayText={currentScene?.onScreenText || form.title}
                captionText={currentScene?.narration || form.script.hook}
                externalProgress={autoPreviewPlaying ? timelineProgress : undefined}
              />
            )}

            {form.scenes.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5">
                  {form.scenes.map((sc, idx) => (
                    <button
                      key={sc.sceneNumber}
                      type="button"
                      onClick={() => {
                        setAutoPreviewPlaying(false);
                        setPreviewSceneIdx(idx);
                      }}
                      className={`flex-1 rounded-lg py-1.5 font-mono-tabular text-[11px] font-semibold transition ${
                        previewSceneIdx === idx
                          ? 'bg-[#B7F36B] text-[#0B0D0C]'
                          : 'bg-[#151917] text-[#929B94] border border-white/10'
                      }`}
                    >
                      S{sc.sceneNumber} ({sc.durationSec}s)
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

function createEmptyProject(exercises: Exercise[]): ContentProject {
  const firstEx = exercises[0];
  return {
    id: `proj-${Date.now().toString(36)}`,
    title: 'New Studio Short',
    topic: '',
    targetAudience: 'Beginner',
    targetMuscleGroup: 'Chest',
    durationSec: 30,
    category: 'Exercise tutorials',
    language: 'English',
    objective: 'Teach crisp joint alignment and tempo control in under 30 seconds.',
    cta: 'Practice this movement with REPWISE stick-figure demos.',
    voiceStyle: 'Coach Energetic',
    soundEffects: true,
    status: 'Draft',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    analytics: { views: 0, engagementRate: 0, completionRate: 0, clicks: 0, conversions: 0 },
    script: {
      hook: '',
      intro: '',
      explanation: '',
      steps: [],
      tips: [],
      mistakes: [],
      closing: '',
      ctaLine: '',
    },
    scenes: firstEx
      ? [
          {
            sceneNumber: 1,
            narration: 'Lock in your starting position before initiating the lift.',
            onScreenText: 'STARTING SETUP',
            poseLabel: firstEx.poses[0]?.label ?? 'Setup',
            exerciseId: firstEx.id,
            animationInstructions: 'Show baseline setup posture.',
            durationSec: 10,
            transition: 'Cut',
            captionTiming: '00:00 - 00:10',
          },
        ]
      : [],
  };
}
