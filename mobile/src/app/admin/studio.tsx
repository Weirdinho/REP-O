import React, { useEffect, useRef, useState } from 'react';
import { Share, Switch, View } from 'react-native';
import type { ContentCategory, ContentProject, ContentScene, ContentVideo, Exercise, MuscleGroup } from '@shared/types/repwise';
import { useAdmin } from '@/components/admin/AdminContext';
import { StickFigure } from '@/components/StickFigure';
import {
  Badge, Button, Card, Chip, ChipRow, ConfirmSheet, EmptyState, ErrorBanner, Field, ListRow, Row, Screen, SectionHeader, Sheet, Text,
} from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';

const CATEGORIES: ContentCategory[] = ['Exercise tutorials', 'Gym mistakes', 'Muscle-building tips', 'Home workouts', 'Beginner guides', 'Training techniques', 'Workout challenges'];
const MUSCLES: MuscleGroup[] = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Forearms', 'Abs & Core', 'Quadriceps', 'Hamstrings', 'Glutes', 'Calves', 'Full Body'];
const AUDIENCES: ContentProject['targetAudience'][] = ['Beginner', 'Intermediate', 'Advanced', 'All Levels'];
const VOICES: ContentProject['voiceStyle'][] = ['Coach Energetic', 'Calm Technical', 'Studio Narrative', 'High-Impact Short'];
const TRANSITIONS: ContentScene['transition'][] = ['Cut', 'Crossfade', 'Slide Up', 'Zoom In'];
const STEPS = ['Input', 'Script', 'Scenes', 'Rig', 'Voice', 'Export'];
const num = (v: string) => Number(v.replace(/[^0-9]/g, '')) || 0;

function emptyProject(ex?: Exercise): ContentProject {
  const now = new Date().toISOString();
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
    createdAt: now,
    updatedAt: now,
    analytics: { views: 0, engagementRate: 0, completionRate: 0, clicks: 0, conversions: 0 },
    script: { hook: '', intro: '', explanation: '', steps: [], tips: [], mistakes: [], closing: '', ctaLine: '' },
    scenes: ex
      ? [{
          sceneNumber: 1,
          narration: 'Lock in your starting position before initiating the lift.',
          onScreenText: 'STARTING SETUP',
          poseLabel: ex.poses[0]?.label ?? 'Setup',
          exerciseId: ex.id,
          animationInstructions: 'Show baseline setup posture.',
          durationSec: 10,
          transition: 'Cut',
          captionTiming: '00:00 - 00:10',
        }]
      : [],
  };
}

const pad = (n: number) => String(n).padStart(2, '0');

export default function AdminStudio() {
  const { overview, setOverview, reload } = useAdmin();
  const { notify, setVideos } = useApp();
  const exercises = overview?.exercises ?? [];
  const projects = overview?.projects ?? [];
  const [form, setForm] = useState<ContentProject | null>(null);
  const [step, setStep] = useState(0);
  const [aiMsg, setAiMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<null | 'gen' | 'save' | 'publish' | 'dup' | 'delete'>(null);
  const [regen, setRegen] = useState<number | null>(null);
  const [previewIdx, setPreviewIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [pickFor, setPickFor] = useState<number | null>(null);
  const [exQuery, setExQuery] = useState('');
  const [delTarget, setDelTarget] = useState<ContentProject | null>(null);
  const inited = useRef(false);

  useEffect(() => {
    if (!inited.current && overview) {
      inited.current = true;
      setForm(projects[0] ?? emptyProject(exercises[0]));
    }
  }, [overview, projects, exercises]);

  const sceneCount = form?.scenes.length ?? 0;
  useEffect(() => {
    if (!playing || sceneCount === 0) return;
    const id = setInterval(() => {
      setProgress((p) => {
        const next = (p + 0.02) % 1;
        setPreviewIdx(Math.min(sceneCount - 1, Math.floor(next * sceneCount)));
        return next;
      });
    }, 80);
    return () => clearInterval(id);
  }, [playing, sceneCount]);

  if (!overview || !form) return null;
  const set = <K extends keyof ContentProject>(k: K, v: ContentProject[K]) => setForm({ ...form, [k]: v });
  const setScript = (k: keyof ContentProject['script'], v: string) => setForm({ ...form, script: { ...form.script, [k]: v } });
  const setScene = (i: number, patch: Partial<ContentScene>) =>
    setForm({ ...form, scenes: form.scenes.map((s, idx) => (idx === i ? { ...s, ...patch } : s)) });
  const select = (p: ContentProject | null) => {
    setForm(p ?? emptyProject(exercises[0]));
    setPreviewIdx(0);
    setStep(0);
    setPlaying(false);
    setError(null);
    setAiMsg(null);
  };

  const scene = form.scenes[previewIdx] ?? form.scenes[0];
  const currentEx = exercises.find((e) => e.id === scene?.exerciseId) ?? exercises.find((e) => e.muscleGroup === form.targetMuscleGroup) ?? exercises[0];
  const upsertLocal = (p: ContentProject) => setOverview((o) => (o ? { ...o, projects: [p, ...o.projects.filter((x) => x.id !== p.id)] } : o));

  const generate = async () => {
    if (!form.topic.trim()) return setError('Enter an exercise or topic in Step 1 first.');
    setError(null);
    setAiMsg(null);
    setBusy('gen');
    try {
      const res = await api<{ title: string; script: ContentProject['script']; scenes: ContentScene[] }>('/api/ai/studio/script', {
        method: 'POST',
        admin: true,
        timeoutMs: 90_000,
        body: {
          topic: form.topic, targetAudience: form.targetAudience, targetMuscleGroup: form.targetMuscleGroup,
          durationSec: form.durationSec, category: form.category, language: form.language, objective: form.objective, cta: form.cta,
        },
      });
      setForm({ ...form, title: res.title || form.title, script: res.script, scenes: res.scenes });
      setPreviewIdx(0);
      setStep(1);
      notify('AI script and stick-figure scenes generated.', 'success');
    } catch (err) {
      setAiMsg(errorMessage(err, 'AI script generation unavailable.'));
    } finally {
      setBusy(null);
    }
  };

  const manualDraft = () => {
    const ex = exercises.find((e) => e.muscleGroup === form.targetMuscleGroup) ?? exercises[0];
    if (!ex) return setError('The exercise catalog is empty.');
    const per = Math.max(4, Math.round(form.durationSec / 3));
    const mk = (i: number, narration: string, text: string, label: string, anim: string, transition: ContentScene['transition']): ContentScene => ({
      sceneNumber: i + 1, narration, onScreenText: text, poseLabel: label, exerciseId: ex.id, animationInstructions: anim,
      durationSec: per, transition, captionTiming: `00:${pad(per * i)} - 00:${pad(per * (i + 1))}`,
    });
    setForm({
      ...form,
      title: form.title === 'New Studio Short' ? form.topic || `${ex.name} Breakdown` : form.title,
      script: {
        hook: `Stop guessing your form on ${form.topic || ex.name}.`,
        intro: `Here is the clean 3-cue visual breakdown for ${form.targetAudience.toLowerCase()} athletes.`,
        explanation: ex.startingPosition,
        steps: ex.movementSequence,
        tips: ex.correctTechnique,
        mistakes: ex.commonMistakes,
        closing: 'Clean reps build long-term strength safely.',
        ctaLine: form.cta,
      },
      scenes: [
        mk(0, `${form.topic || ex.name}: nail your starting stance before adding weight.`, 'SETUP & BRACE', ex.poses[0]?.label ?? 'Starting Position', 'Show setup posture with lime joint markers.', 'Cut'),
        mk(1, ex.correctTechnique[0] || 'Control the eccentric descent smoothly.', 'CONTROL THE TEMPO', ex.poses[1]?.label ?? 'Mid Range', 'Highlight target muscle zone and movement path arrow.', 'Crossfade'),
        mk(2, form.cta || 'Save this form drill and track your sets inside REPWISE.', 'LOG IN REPWISE', ex.poses[2]?.label ?? 'Lockout', 'Clean concentric lockout with CTA badge.', 'Slide Up'),
      ],
    });
    setAiMsg(null);
    setStep(1);
    notify('Structured script & stick-figure scenes drafted for editing.', 'info');
  };

  const regenerate = async (i: number) => {
    setRegen(i);
    setError(null);
    try {
      const res = await api<{ scene: ContentScene }>('/api/ai/studio/regenerate-scene', {
        method: 'POST', admin: true, timeoutMs: 90_000, body: { projectTitle: form.title, scene: form.scenes[i] },
      });
      setScene(i, res.scene);
      notify(`Scene ${form.scenes[i].sceneNumber} regenerated.`, 'success');
    } catch (err) {
      setError(errorMessage(err, 'Scene regeneration requires Gemini API.'));
    } finally {
      setRegen(null);
    }
  };

  const save = async (status?: ContentProject['status']) => {
    setBusy('save');
    setError(null);
    try {
      const res = await api<{ project: ContentProject }>('/api/admin/projects', { method: 'POST', admin: true, body: { ...form, status: status ?? form.status } });
      upsertLocal(res.project);
      setForm(res.project);
      notify(`Project saved (${res.project.status}).`, 'success');
    } catch (err) {
      setError(errorMessage(err, 'Could not save project.'));
    } finally {
      setBusy(null);
    }
  };

  const duplicate = async () => {
    setBusy('dup');
    setError(null);
    try {
      const res = await api<{ project: ContentProject }>('/api/admin/projects', {
        method: 'POST', admin: true,
        body: { ...form, id: `proj-${Date.now().toString(36)}`, title: `${form.title} (Copy)`, status: 'Draft' },
      });
      upsertLocal(res.project);
      setForm(res.project);
      notify('Project duplicated as new draft.', 'success');
    } catch (err) {
      setError(errorMessage(err, 'Could not duplicate the project.'));
    } finally {
      setBusy(null);
    }
  };

  const publish = async () => {
    setBusy('publish');
    setError(null);
    try {
      const saved = await api<{ project: ContentProject }>('/api/admin/projects', { method: 'POST', admin: true, body: form });
      const pub = await api<{ project: ContentProject; video: ContentVideo }>(`/api/admin/projects/${saved.project.id}/publish`, { method: 'POST', admin: true, body: {} });
      setOverview((o) => o ? { ...o, projects: [pub.project, ...o.projects.filter((p) => p.id !== pub.project.id)], videos: [pub.video, ...o.videos.filter((v) => v.id !== pub.video.id)] } : o);
      setVideos((prev) => [pub.video, ...prev.filter((v) => v.id !== pub.video.id)]);
      setForm(pub.project);
      notify('Published to REPWISE Explore vertical feed.', 'success');
    } catch (err) {
      setError(errorMessage(err, 'Publish failed.'));
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!delTarget) return;
    setBusy('delete');
    try {
      await api(`/api/admin/projects/${delTarget.id}`, { method: 'DELETE', admin: true });
      const remaining = projects.filter((p) => p.id !== delTarget.id);
      setOverview((o) => (o ? { ...o, projects: remaining, videos: o.videos.filter((v) => v.id !== `vid-${delTarget.id}`) } : o));
      if (form.id === delTarget.id) select(remaining[0] ?? null);
      notify('Project deleted.', 'info');
      setDelTarget(null);
    } catch (err) {
      notify(errorMessage(err, 'Failed to delete project.'), 'error');
    } finally {
      setBusy(null);
    }
  };

  const exportSpec = async () => {
    const spec = {
      format: 'REPWISE_9_16_RENDER_SPEC',
      resolution: { width: 1080, height: 1920, fps: 60 },
      projectTitle: form.title, voiceStyle: form.voiceStyle, soundEffects: form.soundEffects, scenes: form.scenes,
    };
    try {
      await Share.share({ title: `${form.id}-1080x1920-spec.json`, message: JSON.stringify(spec, null, 2) });
    } catch (err) {
      setError(errorMessage(err, 'Could not share the scene package.'));
    }
  };

  const exList = exercises.filter((e) => !exQuery.trim() || e.name.toLowerCase().includes(exQuery.trim().toLowerCase()));
  const isNew = !projects.some((p) => p.id === form.id);

  return (
    <Screen onRefresh={reload} edges={[]} keyboard>
      <View style={{ gap: 2 }}>
        <Text v="small" tone="muted">9:16 Stick-Figure Video Pipeline · 1080 × 1920</Text>
        <Text v="title">AI Content Generation Studio</Text>
      </View>
      <ErrorBanner message={error} />

      <ChipRow>
        <Chip label="＋ New Project" selected={isNew} onPress={() => select(null)} />
        {projects.map((p) => (
          <Chip key={p.id} label={`${p.title} · ${p.status}`} selected={form.id === p.id} onPress={() => select(p)} />
        ))}
      </ChipRow>

      <Row style={{ gap: 8 }}>
        <Button title="Save Draft" icon="save-outline" variant="secondary" small loading={busy === 'save'} onPress={() => save()} style={{ flex: 1 }} />
        <Button title="Publish" icon="paper-plane-outline" small loading={busy === 'publish'} disabled={form.scenes.length === 0} onPress={publish} style={{ flex: 1 }} />
        {!isNew && <Button title="Delete" variant="danger" small onPress={() => setDelTarget(projects.find((p) => p.id === form.id) ?? null)} />}
      </Row>

      {/* Preview stage */}
      <Card style={{ gap: 10, alignItems: 'center' }}>
        <Row style={{ justifyContent: 'space-between', alignSelf: 'stretch' }}>
          <Text v="small" tone="muted">9:16 Preview</Text>
          <Button title={playing ? 'Stop Timeline' : 'Play Full Timeline'} variant="ghost" small onPress={() => setPlaying((p) => !p)} />
        </Row>
        {currentEx ? (
          <View style={{ width: '100%', maxWidth: 300 }}>
            <StickFigure
              exercise={currentEx}
              aspect="vertical"
              controls={false}
              overlayText={scene?.onScreenText || form.title}
              captionText={scene?.narration || form.script.hook}
              externalProgress={playing ? progress : undefined}
              maxHeight={460}
            />
          </View>
        ) : (
          <EmptyState title="No exercise rig available" />
        )}
        {form.scenes.length > 0 && (
          <ChipRow wrap>
            {form.scenes.map((s, i) => (
              <Chip key={i} label={`S${s.sceneNumber} (${s.durationSec}s)`} selected={previewIdx === i} onPress={() => { setPlaying(false); setPreviewIdx(i); }} />
            ))}
          </ChipRow>
        )}
      </Card>

      <ChipRow>
        {STEPS.map((s, i) => <Chip key={s} label={`${i + 1}. ${s}`} selected={step === i} onPress={() => setStep(i)} />)}
      </ChipRow>

      {aiMsg && (
        <Card style={{ gap: 8 }}>
          <Text v="small">{aiMsg}</Text>
          <Button title="Draft manual scene template instead" variant="secondary" small onPress={manualDraft} />
        </Card>
      )}

      {step === 0 && (
        <Card style={{ gap: 12 }}>
          <Text v="heading">Step 1 — Content Input Brief</Text>
          <Field label="Project Title" value={form.title} onChangeText={(v) => set('title', v)} />
          <Field label="Exercise or Educational Topic *" value={form.topic} onChangeText={(v) => set('topic', v)} placeholder="e.g., Keep your spine neutral on Romanian Deadlifts" multiline />
          <Text v="caption" tone="soft">Target Muscle Group</Text>
          <ChipRow wrap>{MUSCLES.map((m) => <Chip key={m} label={m} selected={form.targetMuscleGroup === m} onPress={() => set('targetMuscleGroup', m)} />)}</ChipRow>
          <Text v="caption" tone="soft">Content Category</Text>
          <ChipRow wrap>{CATEGORIES.map((c) => <Chip key={c} label={c} selected={form.category === c} onPress={() => set('category', c)} />)}</ChipRow>
          <Text v="caption" tone="soft">Target Audience</Text>
          <ChipRow wrap>{AUDIENCES.map((a) => <Chip key={a} label={a} selected={form.targetAudience === a} onPress={() => set('targetAudience', a)} />)}</ChipRow>
          <Row style={{ gap: 10 }}>
            <View style={{ flex: 1 }}><Field label="Duration (15–60s)" keyboardType="number-pad" value={String(form.durationSec)} onChangeText={(v) => set('durationSec', num(v))} /></View>
            <View style={{ flex: 1 }}><Field label="Language" value={form.language} onChangeText={(v) => set('language', v)} /></View>
          </Row>
          <Field label="Educational Objective" value={form.objective} onChangeText={(v) => set('objective', v)} multiline />
          <Field label="Call to Action" value={form.cta} onChangeText={(v) => set('cta', v)} />
          <Button
            title={overview.settings.integrations.geminiConfigured ? 'Generate AI Script & Scenes' : 'Generate AI Script (Requires Key)'}
            icon="sparkles-outline" loading={busy === 'gen'} onPress={generate}
          />
          <Button title="Build Manual Scene Draft" variant="secondary" onPress={manualDraft} />
        </Card>
      )}

      {step === 1 && (
        <Card style={{ gap: 12 }}>
          <SectionHeader title="Step 2 — AI Script Editor" action={{ label: 'Scenes →', onPress: () => setStep(2) }} />
          <Field label="Opening Hook" value={form.script.hook} onChangeText={(v) => setScript('hook', v)} />
          <Field label="Introduction" value={form.script.intro} onChangeText={(v) => setScript('intro', v)} multiline />
          <Field label="Core Biomechanical Explanation" value={form.script.explanation} onChangeText={(v) => setScript('explanation', v)} multiline />
          <Field label="Closing & REPWISE CTA" value={form.script.ctaLine} onChangeText={(v) => setScript('ctaLine', v)} />
        </Card>
      )}

      {step === 2 && (
        <View style={{ gap: 12 }}>
          <SectionHeader
            title="Step 3 — Scene Breakdown Editor"
            action={{
              label: '+ Add Scene',
              onPress: () =>
                setForm({
                  ...form,
                  scenes: [...form.scenes, {
                    sceneNumber: form.scenes.length + 1, narration: 'New coaching cue.', onScreenText: 'FORM CHECK', poseLabel: 'Setup',
                    exerciseId: currentEx?.id, animationInstructions: 'Show clean movement path.', durationSec: 6, transition: 'Crossfade', captionTiming: '00:00 - 00:06',
                  }],
                }),
            }}
          />
          {form.scenes.length === 0 && <EmptyState title="No scenes yet" body="Generate with AI or add a scene manually." />}
          {form.scenes.map((sc, i) => (
            <Card key={i} style={{ gap: 10, borderColor: previewIdx === i ? '#B7F36B' : undefined }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Text v="heading" tone="accent" onPress={() => setPreviewIdx(i)}>Scene {sc.sceneNumber} · {sc.durationSec}s</Text>
                <Row style={{ gap: 4 }}>
                  <Button title="Regenerate" icon="refresh" variant="secondary" small loading={regen === i} onPress={() => regenerate(i)} />
                  <Button
                    title="" icon="trash-outline" variant="danger" small
                    onPress={() => {
                      setForm({ ...form, scenes: form.scenes.filter((_, k) => k !== i).map((s, k) => ({ ...s, sceneNumber: k + 1 })) });
                      setPreviewIdx(0);
                    }}
                  />
                </Row>
              </Row>
              <Field label="On-screen headline" value={sc.onScreenText} onChangeText={(v) => setScene(i, { onScreenText: v })} />
              <ListRow icon="body-outline" title={`Rig: ${exercises.find((e) => e.id === sc.exerciseId)?.name ?? 'Choose exercise'}`} onPress={() => { setExQuery(''); setPickFor(i); }} />
              <Field label="Narration" value={sc.narration} onChangeText={(v) => setScene(i, { narration: v })} multiline />
              <Field label="Duration (2–25s)" keyboardType="number-pad" value={String(sc.durationSec)} onChangeText={(v) => setScene(i, { durationSec: num(v) })} />
              <ChipRow wrap>{TRANSITIONS.map((tr) => <Chip key={tr} label={tr} selected={sc.transition === tr} onPress={() => setScene(i, { transition: tr })} />)}</ChipRow>
            </Card>
          ))}
        </View>
      )}

      {step === 3 && (
        <Card style={{ gap: 8 }}>
          <Text v="heading">Step 4 — Stick-Figure Rig & Keyframes</Text>
          <Text v="small" tone="muted">Every scene binds to REPWISE vector joint geometry and muscle highlight rings.</Text>
          {currentEx && (
            <>
              <Row style={{ justifyContent: 'space-between' }}><Text v="small" tone="muted">Active Rig</Text><Text v="bodyStrong" tone="accent">{currentEx.name}</Text></Row>
              <Row style={{ justifyContent: 'space-between' }}><Text v="small" tone="muted">Highlighted Zones</Text><Text v="small">{currentEx.highlightZones.join(', ')}</Text></Row>
              <Row style={{ justifyContent: 'space-between' }}><Text v="small" tone="muted">Keyframes</Text><Text v="mono">{currentEx.poses.length} poses</Text></Row>
            </>
          )}
        </Card>
      )}

      {step === 4 && (
        <Card style={{ gap: 12 }}>
          <Text v="heading">Step 5 — Voice Narration & Captions</Text>
          <Text v="small" tone="muted">Voice synthesis is not available yet. Subtitle timing and voice profile are saved with the project.</Text>
          <Text v="caption" tone="soft">Voice Style Profile</Text>
          <ChipRow wrap>{VOICES.map((v) => <Chip key={v} label={v} selected={form.voiceStyle === v} onPress={() => set('voiceStyle', v)} />)}</ChipRow>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text v="small" style={{ flex: 1 }}>Include subtle rep-transition sound cues</Text>
            <Switch value={form.soundEffects} onValueChange={(v) => set('soundEffects', v)} />
          </Row>
        </Card>
      )}

      {step === 5 && (
        <Card style={{ gap: 12 }}>
          <Text v="heading">Step 6 — Export & Content Management</Text>
          <Badge label={form.status} />
          <Text v="small" tone="muted">MP4 rendering is not available yet. Share the 1080×1920 scene package JSON or publish directly to the REPWISE Explore feed.</Text>
          <Button title="Export 1080×1920 Scene JSON" icon="download-outline" onPress={exportSpec} disabled={form.scenes.length === 0} />
          <Button title="Duplicate" icon="copy-outline" variant="secondary" loading={busy === 'dup'} onPress={duplicate} />
          <Button title="Approve" icon="checkmark-circle-outline" variant="secondary" onPress={() => save('Approved')} />
          <Button title="Archive" icon="archive-outline" variant="secondary" onPress={() => save('Archived')} />
          <Row style={{ justifyContent: 'space-between' }}>
            <View><Text v="label" tone="muted">Views</Text><Text v="mono">{form.analytics.views.toLocaleString()}</Text></View>
            <View><Text v="label" tone="muted">Engage</Text><Text v="mono">{form.analytics.engagementRate}%</Text></View>
            <View><Text v="label" tone="muted">Complete</Text><Text v="mono">{form.analytics.completionRate}%</Text></View>
            <View><Text v="label" tone="muted">Signups</Text><Text v="mono" tone="accent">{form.analytics.conversions}</Text></View>
          </Row>
        </Card>
      )}

      <Sheet visible={pickFor !== null} onClose={() => setPickFor(null)} title="Choose stick-figure rig">
        <Field placeholder="Search exercises" value={exQuery} onChangeText={setExQuery} />
        {exList.slice(0, 60).map((e) => (
          <ListRow key={e.id} title={e.name} subtitle={e.muscleGroup} onPress={() => { if (pickFor !== null) setScene(pickFor, { exerciseId: e.id }); setPickFor(null); }} />
        ))}
      </Sheet>
      <ConfirmSheet
        visible={!!delTarget}
        title="Delete project?"
        body={`“${delTarget?.title}” and its published Explore video (if any) will be permanently deleted.`}
        confirmLabel="Delete project"
        destructive
        loading={busy === 'delete'}
        onConfirm={remove}
        onClose={() => setDelTarget(null)}
      />
    </Screen>
  );
}
