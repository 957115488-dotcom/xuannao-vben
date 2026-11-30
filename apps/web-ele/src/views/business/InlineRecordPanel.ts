import { defineComponent, h } from 'vue';

// Render the existing record forms inside their caller, without another overlay.
export const DialogsOnly = defineComponent({
  inheritAttrs: false,
  setup(_, { slots, attrs }) {
    return () => h('div', [attrs.error ? h('p', { role: 'alert' }, String(attrs.error)) : null, slots.dialogs?.()]);
  },
});
export default defineComponent({
  inheritAttrs: false,
  props: { modelValue: { type: Boolean, default: true }, title: String },
  setup(props, { slots }) {
    return () => props.modelValue ? h('section', { class: 'inline-record-panel' }, [
      props.title ? h('h3', { class: 'mb-4 text-lg font-semibold' }, props.title) : null,
      slots.actions?.(), slots.default?.(),
      slots.footer ? h('div', { class: 'mt-4 flex justify-end' }, slots.footer()) : null,
    ]) : null;
  },
});
