import { defineComponent, h } from 'vue';
import { ElDialog } from 'element-plus';
import './people-office.css';

/** Shared shell; each workflow keeps its fields, width and named slots. */
export default defineComponent({
  name: 'PeopleOfficeDialog',
  inheritAttrs: false,
  props: { readOnly: Boolean },
  setup(props, { attrs, slots }) {
    return () => h(ElDialog, {
      top: '5vh',
      closeOnClickModal: props.readOnly,
      ...attrs,
      class: ['people-office-dialog', attrs.class],
    }, slots);
  },
});
