import { Directive, input } from '@angular/core';

/** Share the local dialog state only with the Button in the trigger slot. */
@Directive({ selector: '[a2uiModalTrigger]', standalone: true })
export class ModalTriggerDirective {
  readonly expanded = input.required<boolean | undefined>({ alias: 'a2uiModalTrigger' });
}
