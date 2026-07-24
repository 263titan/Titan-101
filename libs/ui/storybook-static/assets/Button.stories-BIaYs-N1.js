import{j as e}from"./jsx-runtime-D_zvdyIk.js";import{r as x}from"./index-Y0gaZlcC.js";const b={primary:"bg-[var(--titan-brand)] text-white hover:opacity-90 active:opacity-80 border-transparent",secondary:"bg-[var(--titan-bg-raised)] text-[var(--titan-text)] border-[var(--titan-border)] hover:bg-[var(--titan-bg-overlay)]",ghost:"bg-transparent text-[var(--titan-text)] border-transparent hover:bg-[var(--titan-bg-raised)]",danger:"bg-[var(--titan-error)] text-white hover:opacity-90 active:opacity-80 border-transparent",success:"bg-[var(--titan-success)] text-white hover:opacity-90 active:opacity-80 border-transparent"},T={xs:"h-6  px-2   text-[11px] gap-1   rounded",sm:"h-7  px-2.5 text-[12px] gap-1.5 rounded",md:"h-8  px-3   text-[13px] gap-2   rounded-md",lg:"h-10 px-4   text-[14px] gap-2   rounded-md"},y=x.forwardRef(({variant:a="secondary",size:s="md",loading:r=!1,icon:t,iconRight:n,fullWidth:f=!1,children:o,className:w="",disabled:j,...N},q)=>{const R=j||r;return e.jsxs("button",{ref:q,disabled:R,className:["inline-flex items-center justify-center font-medium border","transition-all duration-150 select-none cursor-pointer","focus:outline-none focus:ring-2 focus:ring-[var(--titan-brand)] focus:ring-offset-1","disabled:opacity-50 disabled:cursor-not-allowed",b[a],T[s],f?"w-full":"",w].join(" "),...N,children:[r?e.jsx(D,{size:s==="lg"?16:12}):t?e.jsx("span",{className:"shrink-0",children:t}):null,o&&e.jsx("span",{children:o}),!r&&n&&e.jsx("span",{className:"shrink-0 ml-auto",children:n})]})});y.displayName="Button";const S=x.forwardRef(({size:a="md",variant:s="ghost",label:r,children:t,className:n="",...f},o)=>e.jsx("button",{ref:o,"aria-label":r,title:r,className:["inline-flex items-center justify-center border rounded","transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-[var(--titan-brand)]","disabled:opacity-50 disabled:cursor-not-allowed",b[s],a==="xs"?"w-6 h-6":a==="sm"?"w-7 h-7":a==="lg"?"w-10 h-10":"w-8 h-8",n].join(" "),...f,children:t}));S.displayName="IconButton";function D({size:a=14}){return e.jsxs("svg",{width:a,height:a,viewBox:"0 0 24 24",className:"animate-spin",fill:"none",stroke:"currentColor",strokeWidth:2.5,children:[e.jsx("circle",{cx:"12",cy:"12",r:"10",strokeOpacity:.25}),e.jsx("path",{d:"M12 2a10 10 0 0 1 10 10",strokeLinecap:"round"})]})}y.__docgenInfo={description:"",methods:[],displayName:"Button",props:{variant:{required:!1,tsType:{name:"union",raw:"'primary' | 'secondary' | 'ghost' | 'danger' | 'success'",elements:[{name:"literal",value:"'primary'"},{name:"literal",value:"'secondary'"},{name:"literal",value:"'ghost'"},{name:"literal",value:"'danger'"},{name:"literal",value:"'success'"}]},description:"",defaultValue:{value:"'secondary'",computed:!1}},size:{required:!1,tsType:{name:"union",raw:"'xs' | 'sm' | 'md' | 'lg'",elements:[{name:"literal",value:"'xs'"},{name:"literal",value:"'sm'"},{name:"literal",value:"'md'"},{name:"literal",value:"'lg'"}]},description:"",defaultValue:{value:"'md'",computed:!1}},loading:{required:!1,tsType:{name:"boolean"},description:"",defaultValue:{value:"false",computed:!1}},icon:{required:!1,tsType:{name:"ReactReactNode",raw:"React.ReactNode"},description:""},iconRight:{required:!1,tsType:{name:"ReactReactNode",raw:"React.ReactNode"},description:""},fullWidth:{required:!1,tsType:{name:"boolean"},description:"",defaultValue:{value:"false",computed:!1}},className:{defaultValue:{value:"''",computed:!1},required:!1}}};S.__docgenInfo={description:"",methods:[],displayName:"IconButton",props:{size:{required:!1,tsType:{name:"union",raw:"'xs' | 'sm' | 'md' | 'lg'",elements:[{name:"literal",value:"'xs'"},{name:"literal",value:"'sm'"},{name:"literal",value:"'md'"},{name:"literal",value:"'lg'"}]},description:"",defaultValue:{value:"'md'",computed:!1}},variant:{required:!1,tsType:{name:"union",raw:"'primary' | 'secondary' | 'ghost' | 'danger' | 'success'",elements:[{name:"literal",value:"'primary'"},{name:"literal",value:"'secondary'"},{name:"literal",value:"'ghost'"},{name:"literal",value:"'danger'"},{name:"literal",value:"'success'"}]},description:"",defaultValue:{value:"'ghost'",computed:!1}},label:{required:!0,tsType:{name:"string"},description:""},className:{defaultValue:{value:"''",computed:!1},required:!1}}};const B={title:"Atoms/Button",component:y,tags:["autodocs"],argTypes:{variant:{control:"select",options:["primary","secondary","ghost","danger","success"]},size:{control:"select",options:["xs","sm","md","lg"]},loading:{control:"boolean"},disabled:{control:"boolean"},fullWidth:{control:"boolean"}}},l={args:{children:"Primary",variant:"primary"}},i={args:{children:"Secondary",variant:"secondary"}},c={args:{children:"Ghost",variant:"ghost"}},d={args:{children:"Danger",variant:"danger"}},u={args:{children:"Success",variant:"success"}},m={args:{children:"Small",size:"sm"}},p={args:{children:"Large",size:"lg"}},g={args:{children:"Loading...",loading:!0}},h={args:{children:"Disabled",disabled:!0}},v={args:{children:"Full Width",fullWidth:!0}};l.parameters={...l.parameters,docs:{...l.parameters?.docs,source:{originalSource:`{
  args: {
    children: 'Primary',
    variant: 'primary'
  }
}`,...l.parameters?.docs?.source}}};i.parameters={...i.parameters,docs:{...i.parameters?.docs,source:{originalSource:`{
  args: {
    children: 'Secondary',
    variant: 'secondary'
  }
}`,...i.parameters?.docs?.source}}};c.parameters={...c.parameters,docs:{...c.parameters?.docs,source:{originalSource:`{
  args: {
    children: 'Ghost',
    variant: 'ghost'
  }
}`,...c.parameters?.docs?.source}}};d.parameters={...d.parameters,docs:{...d.parameters?.docs,source:{originalSource:`{
  args: {
    children: 'Danger',
    variant: 'danger'
  }
}`,...d.parameters?.docs?.source}}};u.parameters={...u.parameters,docs:{...u.parameters?.docs,source:{originalSource:`{
  args: {
    children: 'Success',
    variant: 'success'
  }
}`,...u.parameters?.docs?.source}}};m.parameters={...m.parameters,docs:{...m.parameters?.docs,source:{originalSource:`{
  args: {
    children: 'Small',
    size: 'sm'
  }
}`,...m.parameters?.docs?.source}}};p.parameters={...p.parameters,docs:{...p.parameters?.docs,source:{originalSource:`{
  args: {
    children: 'Large',
    size: 'lg'
  }
}`,...p.parameters?.docs?.source}}};g.parameters={...g.parameters,docs:{...g.parameters?.docs,source:{originalSource:`{
  args: {
    children: 'Loading...',
    loading: true
  }
}`,...g.parameters?.docs?.source}}};h.parameters={...h.parameters,docs:{...h.parameters?.docs,source:{originalSource:`{
  args: {
    children: 'Disabled',
    disabled: true
  }
}`,...h.parameters?.docs?.source}}};v.parameters={...v.parameters,docs:{...v.parameters?.docs,source:{originalSource:`{
  args: {
    children: 'Full Width',
    fullWidth: true
  }
}`,...v.parameters?.docs?.source}}};const V=["Primary","Secondary","Ghost","Danger","Success","Small","Large","Loading","Disabled","FullWidth"];export{d as Danger,h as Disabled,v as FullWidth,c as Ghost,p as Large,g as Loading,l as Primary,i as Secondary,m as Small,u as Success,V as __namedExportsOrder,B as default};
