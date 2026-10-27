'use client';
import { Children,isValidElement,type ReactNode,type AriaAttributes } from 'react';
import { Select } from 'radix-ui';
import { Check,ChevronDown } from 'lucide-react';

type Option={value:string;label:string;disabled?:boolean;group?:string};
type Props={value:string;onValueChange:(value:string)=>void;children:ReactNode;id?:string;name?:string;disabled?:boolean;required?:boolean;className?:string;'aria-label'?:string;'aria-describedby'?:string;'aria-invalid'?:AriaAttributes['aria-invalid']};
const emptyValue='__lab_select_empty__';

function readOptions(children:ReactNode,group?:string):Option[]{
 const options:Option[]=[];
 Children.forEach(children,child=>{
  if(!isValidElement<{value?:string;children?:ReactNode;label?:string;disabled?:boolean}>(child))return;
  if(child.type==='optgroup')options.push(...readOptions(child.props.children,child.props.label));
  if(child.type==='option'){
   const label=Children.toArray(child.props.children).join('');
   options.push({value:child.props.value??label,label,disabled:child.props.disabled,group});
  }
 });
 return options;
}

export default function SelectField({value,onValueChange,children,id,name,disabled,required,className='',...aria}:Props){
 const options=readOptions(children);
 const groups=[...new Set(options.map(option=>option.group))];
 function item(option:Option){return <Select.Item className="lab-select-option" key={option.value} value={option.value||emptyValue} disabled={option.disabled}><Select.ItemText>{option.label}</Select.ItemText><Select.ItemIndicator className="lab-select-check"><Check size={15}/></Select.ItemIndicator></Select.Item>;}
 // Blank options use our sentinel. A raw empty value can be emitted by the
 // hidden native select while a controlled value is restored inside a form.
 return <Select.Root value={value||emptyValue} onValueChange={next=>{if(next)onValueChange(next===emptyValue?'':next);}} name={name} disabled={disabled} required={required}>
  <Select.Trigger {...aria} id={id} className={`lab-select ${className}`}><Select.Value className="lab-select-value"/><Select.Icon className="lab-select-arrow"><ChevronDown size={16}/></Select.Icon></Select.Trigger>
  <Select.Portal><Select.Content className="lab-select-menu" position="popper" side="bottom" align="start" sideOffset={6} collisionPadding={12}><Select.Viewport className="lab-select-options">{groups.map((group,index)=>group?<Select.Group key={group}><Select.Label className="lab-select-group">{group}</Select.Label>{options.filter(option=>option.group===group).map(item)}</Select.Group>:<Select.Group key={`ungrouped-${index}`}>{options.filter(option=>!option.group).map(item)}</Select.Group>)}</Select.Viewport></Select.Content></Select.Portal>
 </Select.Root>;
}
