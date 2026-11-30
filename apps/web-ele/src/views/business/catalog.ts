import modules from './modules.json';
export interface BusinessFeature {
  title: string;
  description: string;
  path: string;
}
export interface BusinessArea {
  key: string;
  title: string;
  subtitle: string;
  responsibility: string;
  flow: string[];
  features: BusinessFeature[];
}

export const businessAreas: BusinessArea[] = [
 { key:'customer',title:'客户管理',subtitle:'沉淀公司的企业客户资产',responsibility:'统一维护企业档案、联系人、公海、客户归属与服务记录。',flow:['客户建档','归属分配','关系维护','服务回访'],features:[
 {title:'客户档案',description:'维护企业资料与合作阶段，关联全部商务和交付记录。',path:'/business/customer/customers'},
 {title:'联系人名录',description:'查询授权范围内的客户联系人。',path:'/business/customer/contacts'},
 {title:'公海池',description:'按普通、成交和优质分类查看公海客户。',path:'/business/customer/pool'},
 {title:'捞取分配',description:'领取、分配和转交客户，保留交接记录。',path:'/business/customer/assignments'},
 ]},
  {
    key: 'sales',
    title: '销售管理',
    subtitle: '从客户积累到合作落地',
    responsibility: '管理业务员线索开发、拜访跟进、商机推进、签约回款与销售目标。',
    flow: ['客户建档', '商机跟进', '报价与合同', '交付协同', '回款跟进'],
    features: [],
  },
  {
    key: 'product',
    title: '产品设计',
    subtitle: '从产品规划、用户研究到方案设计与效果验证',
    responsibility: '维护产品与路线图，研究用户和竞品，管理反馈、需求、PRD、原型、评审、交接及复盘。',
    flow: ['产品规划', '用户研究', '需求与设计', '评审交接', '验证复盘'],
    features: [],
  },
  {
    key: 'research',
    title: '研发管理',
    subtitle: '贯通需求承接、迭代开发、质量发布与持续改进',
    responsibility: '承接研发交接，组织迭代与技术评审，维护代码构建、测试部署、线上故障及改进记录。',
    flow: ['需求承接', '迭代与设计', '开发与评审', '测试与部署', '故障与改进'],
    features: [],
  },
  {
    key: 'delivery',
    title: '项目交付',
    subtitle: '从项目登记走向交付验收',
    responsibility: '管理项目计划、里程碑、风险、变更与交付验收。',
    flow: ['项目立项', '计划与分工', '执行与风险', '交付验收', '项目复盘'],
    features: [
      {
        title: '项目台账',
        description:
          '维护项目基础资料、负责人、预算与状态；字段按现有权限显示。',
        path: '/business/delivery/projects',
      },
    ],
  },
  {
    key: 'finance',
    title: '财务管理',
    subtitle: '建立费用、资金与预算的业务入口',
    responsibility:
      '办理费用报销、收付款、发票与预算，员工薪酬继续在人事管理中维护。',
    flow: ['业务申请', '审批确认', '收付款处理', '凭证归档', '预算分析'],
    features: [],
  },
  {
    key: 'office',
    title: '行政办公',
    subtitle: '支撑日常办公与公共事务',
    responsibility: '管理文档、采购、资产、用印、会议与办公服务。',
    flow: ['事务申请', '审批安排', '办理执行', '结果登记', '资料归档'],
    features: [],
  },
];
for (const area of businessAreas) {
  area.features.push(
    ...modules
      // Presentation groups are independent of existing business URLs and policies.
      .filter((module) => (module.key === 'requirements' ? 'product' : module.area) === area.key)
      .map((module) => ({
        title: module.title,
        description: module.description,
        path: `/business/${module.area}/${module.key}`,
      })),
  );
}
export const peopleGroups = [
  {
    title: '组织与人员',
    description: '组织、岗位、员工与合同',
    path: '/oa/people',
  },
  {
    title: '招聘与成长',
    description: '招聘入职、培训、绩效与离职',
    path: '/oa/growth',
  },
  {
    title: '考勤与薪酬',
    description: '考勤记录、薪酬福利与人事报表',
    path: '/oa/compensation',
  },
  {
    title: '员工服务',
    description: '请假、审批、自助申请与通知',
    path: '/oa/service',
  },
];
