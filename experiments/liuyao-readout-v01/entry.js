// Test integration injects this factory into the form's setup scope.
function guardedCast({recognize, cast, form, page, module, message, watch, timeout=15000}) {
  let pending;
  let ownMessage='';
  function invalidate() {
    if (pending) pending.cancel();
    pending=undefined;
    if (ownMessage && message.value===ownMessage) message.value='';
    ownMessage='';
  }
  watch([form,page,module],invalidate,{deep:true,flush:'sync'});
  return async function submit() {
    if (pending || page.value!=='input') return;
    message.value='';
    let cancel;
    const cancelled=new Promise(resolve=>{cancel=()=>resolve('CANCELLED');});
    const token={cancel};
    pending=token;
    let timer;
    let status;
    try {
      const deadline=new Promise(resolve=>{timer=setTimeout(()=>resolve('ERROR'),timeout);});
      status=await Promise.race([recognize(form.question),cancelled,deadline]);
    } catch {
      status='ERROR';
    } finally {
      clearTimeout(timer);
    }
    if (pending!==token) return;
    pending=undefined;
    if (status==='SINGLE') return cast();
    ownMessage=status==='MULTIPLE' ? '一次只问一件事，请修改占问内容。' :
      status==='UNRESOLVED' ? '暂时无法判断问题数量，请调整表述。' :
      '问题识别失败，请稍后重试。';
    message.value=ownMessage;
  };
}
