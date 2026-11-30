import { defineComponent, h } from 'vue';
import { ElDrawer } from 'element-plus';
import './people-office.css';

/** Keep specialist side panels while sharing dialog spacing and close behavior. */
export default defineComponent({
  name: 'PeopleOfficeDrawer',
  inheritAttrs: false,
  props: { readOnly: Boolean },
  setup(props, { attrs, slots }) {
    return () => h(ElDrawer, {
      closeOnClickModal: props.readOnly,
      ...attrs,
      class: ['people-office-drawer', attrs.class],
    }, slots);
  },
});
