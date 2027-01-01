import { StepScene } from '../../lib/step-scene';
import { loadShapes } from './country-shapes';
import { warmSkin } from './earth-sheet';
import type { Skin } from './earth-skin';

/** A scene that draws the Earth. The coastlines are fetched, and the Earth is painted, before it starts. */
export abstract class EarthScene extends StepScene {
  /** The painted Earths that the scene uses, made ready before it starts. */
  protected get skins(): readonly Skin[] {
    return [];
  }

  protected override async load() {
    await loadShapes();
    if (!this.signal.aborted) this.skins.forEach(warmSkin);
  }

  protected override describeProblem() {
    return "The coastlines couldn't be downloaded, so there is no picture. Check your connection and reload the page.";
  }
}
