import React from 'react';
import { Text, View } from 'react-native';
import { Button } from '../../ui';
export function CancellationDisposition({ value, onChange, disabled = false, lines, choices, onLineChange }: {
  value: 'RESTOCK' | 'DISCARD' | undefined; onChange: (value: 'RESTOCK' | 'DISCARD') => void; disabled?: boolean;
  lines?: Array<{id:number;name:string}>; choices?:Record<number,'RESTOCK'|'DISCARD'>;
  onLineChange?:(id:number,value:'RESTOCK'|'DISCARD')=>void;
}) {
  return <View style={{ gap: 8 }}><Text>Xác nhận tình trạng món trước khi xử lý kho.</Text>
    <Button label="Món phải bỏ — ghi hao hụt" variant={value === 'DISCARD' ? 'primary' : 'secondary'} disabled={disabled} onPress={() => onChange('DISCARD')} />
    <Button label="Món còn dùng được — nhập lại" variant={value === 'RESTOCK' ? 'primary' : 'secondary'} disabled={disabled} onPress={() => onChange('RESTOCK')} />
    {lines&&onLineChange&&lines.map(line=><View key={line.id} style={{gap:6}}><Text>{line.name}</Text>
      <Button label={`Nhập lại: ${line.name}`} variant={(choices?.[line.id]??value)==='RESTOCK'?'primary':'secondary'} disabled={disabled} onPress={()=>onLineChange(line.id,'RESTOCK')}/>
      <Button label={`Hao hụt: ${line.name}`} variant={(choices?.[line.id]??value)==='DISCARD'?'primary':'secondary'} disabled={disabled} onPress={()=>onLineChange(line.id,'DISCARD')}/>
    </View>)}
  </View>;
}
