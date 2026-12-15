import { useStore } from '../store';
import { openProjectFromFile, saveProjectToFile } from './fileio';

/** Save the current project as a single `.qwr` bundle and report the result. */
export async function saveProjectWithFeedback(): Promise<boolean> {
  try {
    const res = await saveProjectToFile(useStore.getState().project);
    if (!res.saved) return false;
    useStore.getState().setSaveStatus('saved', Date.now());
    useStore.getState().showToast('Project saved — everything is in one .qwr bundle', 'success');
    return true;
  } catch (err) {
    useStore.getState().setSaveStatus('error');
    useStore.getState().showToast(err instanceof Error ? err.message : 'Could not save the project', 'error');
    return false;
  }
}

/** Open a `.qwr` project through the native dialog (Tauri) or file picker (browser). */
export async function openProjectWithFeedback(): Promise<boolean> {
  try {
    const res = await openProjectFromFile();
    if (!res) return false;
    useStore.getState().replaceProject(res.project);
    useStore.getState().showToast(`Opened “${res.project.name}”`, 'success');
    return true;
  } catch (err) {
    useStore.getState().showToast(err instanceof Error ? err.message : 'Could not open that project file', 'error');
    return false;
  }
}
