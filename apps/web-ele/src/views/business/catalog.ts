import modules from './modules.json';
export interface BusinessFeature { title: string; description: string; path: string }
export interface BusinessArea { key: string; title: string; subtitle: string; responsibility: string; flow: string[]; features: BusinessFeature[] }

export const businessAreas: BusinessArea[] = [
  {
    "key": "sales",
    "title": "销售与客户",
    "subtitle": "从客户积累到合作落地",
    "responsibility": "集中管理客户、商机、报价、销售合同与回款计划。",
    "flow": [
      "客户建档",
      "商机跟进",
      "报价与合同",
      "交付协同",
      "回款跟进"
    ],
    "features": [
      {
        "title": "客户台账",
        "description": "查询、维护和导出权限范围内的客户基础记录。",
        "path": "/business/sales/customers"
      }
    ]
  },
  {
    "key": "research",
    "title": "产品与研发",
    "subtitle": "让需求、研发和版本形成闭环",
    "responsibility": "承接业务需求，规划产品版本，跟踪研发任务、质量与发布。",
    "flow": [
      "需求收集",
      "评审排期",
      "研发执行",
      "测试验收",
      "版本发布"
    ],
    "features": []
  },
  {
    "key": "delivery",
    "title": "项目与交付",
    "subtitle": "从项目登记走向交付验收",
    "responsibility": "管理项目计划、里程碑、风险、变更与交付验收。",
    "flow": [
      "项目立项",
      "计划与分工",
      "执行与风险",
      "交付验收",
      "项目复盘"
    ],
    "features": [
      {
        "title": "项目台账",
        "description": "维护项目基础资料、负责人、预算与状态；字段按现有权限显示。",
        "path": "/business/delivery/projects"
      }
    ]
  },
  {
    "key": "finance",
    "title": "财务管理",
    "subtitle": "建立费用、资金与预算的业务入口",
    "responsibility": "办理费用报销、收付款、发票与预算，员工薪酬继续在人事管理中维护。",
    "flow": [
      "业务申请",
      "审批确认",
      "收付款处理",
      "凭证归档",
      "预算分析"
    ],
    "features": []
  },
  {
    "key": "office",
    "title": "行政办公",
    "subtitle": "支撑日常办公与公共事务",
    "responsibility": "管理文档、采购、资产、用印、会议与办公服务。",
    "flow": [
      "事务申请",
      "审批安排",
      "办理执行",
      "结果登记",
      "资料归档"
    ],
    "features": [
      {
        "title": "文档台账",
        "description": "维护文档基础记录与共享权限；此入口暂不提供文件知识库功能。",
        "path": "/business/office/documents"
      }
    ]
  }
];
for (const area of businessAreas) {
  area.features.push(...modules.filter(module => module.area === area.key).map(module => ({ title: module.title, description: module.description, path: `/business/${module.area}/${module.key}` })));
}
export const peopleGroups = [
  {
    "title": "组织与人员",
    "description": "组织、岗位、员工与合同",
    "path": "/oa/people"
  },
  {
    "title": "招聘与成长",
    "description": "招聘入职、培训、绩效与离职",
    "path": "/oa/growth"
  },
  {
    "title": "考勤与薪酬",
    "description": "考勤记录、薪酬福利与人事报表",
    "path": "/oa/compensation"
  },
  {
    "title": "员工服务",
    "description": "请假、审批、自助申请与通知",
    "path": "/oa/service"
  }
];
