import { TestBed } from '@angular/core/testing';
import { expect, it } from 'vitest';
import { A2uiAudioPlayerComponent } from './audio-player.component';
import { A2uiImageComponent } from './image.component';
import { A2uiVideoComponent } from './video.component';

for (const [tag, component, source] of [
  ['audio', A2uiAudioPlayerComponent, 'chime.mp3'],
  ['img', A2uiImageComponent, 'lisbon.webp'],
  ['video', A2uiVideoComponent, 'demo.mp4'],
] as const) {
  it(`mounts ${tag} only while its URL is available`, () => {
    const fixture = TestBed.createComponent<unknown>(component);
    const media = () => fixture.nativeElement.querySelector(tag);
    fixture.detectChanges();
    expect(media()).toBeNull();
    fixture.componentRef.setInput('url', source);
    fixture.detectChanges();
    expect(media()?.getAttribute('src')).toBe(source);
    for (const missing of ['  ', undefined]) {
      fixture.componentRef.setInput('url', missing);
      fixture.detectChanges();
      expect(media()).toBeNull();
    }
  });
}
