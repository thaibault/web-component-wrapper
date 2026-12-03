// -*- coding: utf-8 -*-
/** @module WebParts/binding */
'use strict'
/* !
    region header
    [Project page](https://tsickert.com/web-component-wrapper)

    Copyright Torben Sickert (info["~at~"]tsickert.com) 16.12.2012

    License
    -------

    This library written by Torben Sickert stands under a creative commons
    naming 4.0 international license.
    See https://creativecommons.org/licenses/by/4.0/deed.de
    endregion
*/
// region imports
import type {
    CompilationResult,
    EvaluationResult,
    KnownEventName,
    KnownWindowEventMap,
    Mapping,
    PositiveEvaluationResult
} from 'clientnode'

import type {EventCallbackMapping} from '../type'
import type Web from '../Web'

import {compile, delimitedToCamelCase, evaluate, represent} from 'clientnode'

import {log} from './log'
// endregion
/**
 * Component properties and methods needed to bind dom nodes.
 */
export type BindingComponent = Pick<
    Web,
    'addSecureEventListener' |
    'applyBinding' |
    'applyBindings' |
    'domNodeEventBindings'
>
/**
 * Deregisters all event listeners registered via "addSecureEventListener".
 * @param component - Component to bind to.
 */
export const unregisterDomNodeEventBindings = (
    component: BindingComponent
): void => {
    for (const map of component.domNodeEventBindings.values())
        for (const deregister of map.values())
            deregister()
}
/**
 * Binds properties and event handler to the given dom node.
 * @param component - Component to bind to.
 * @param domNode - Node to start traversing from.
 * @param scope - Scope to render property value again.
 * @param eventBindings - Indicates whether to bind event handler.
 * @param valueBindings - Indicates whether to bind attribute and property
 * values.
 */
export const applyBinding = (
    component: BindingComponent,
    domNode: Node,
    scope: Mapping<unknown>,
    eventBindings = true,
    valueBindings = true
): void => {
    if (!(domNode as Partial<HTMLElement>).getAttributeNames)
        return

    for (const attributeName of (domNode as HTMLElement).getAttributeNames(
    )) {
        let name: KnownEventName | undefined
        if (attributeName.startsWith('data-bind-'))
            name = attributeName.substring('data-bind-'.length) as
                KnownEventName
        else if (attributeName.startsWith('bind-'))
            name = attributeName.substring('bind-'.length) as
                KnownEventName

        if (name) {
            const value: null | string = (domNode as HTMLElement)
                .getAttribute(attributeName)

            if (value === null)
                continue

            if (
                valueBindings &&
                (
                    name.startsWith('attribute-') ||
                    name.startsWith('property-')
                )
            ) {
                const evaluated: EvaluationResult =
                    evaluate(value, {scope, binding: domNode})

                if (evaluated.error) {
                    void log.warn(
                        'Error occurred during processing given',
                        `attribute binding "${attributeName}" on node:`,
                        domNode,
                        evaluated.error
                    )
                    continue
                }

                if (name.startsWith('attribute-'))
                    (domNode as HTMLElement).setAttribute(
                        name.substring('attribute-'.length),
                        (evaluated as PositiveEvaluationResult).result
                    )
                else
                    /*
                        NOTE: Cast to "textContent" to have a writable
                        property here.
                    */
                    domNode[delimitedToCamelCase(
                        name.substring('property-'.length)
                    ) as 'textContent'] =
                        (evaluated as PositiveEvaluationResult).result
            } else if (eventBindings && name.startsWith('on-')) {
                name =
                    delimitedToCamelCase(name.substring('on-'.length)) as
                        KnownEventName

                scope = {
                    log,
                    event: undefined,
                    parameters: undefined,
                    ...scope
                }
                /*
                    NOTE: We pre-compile event listener since they should
                    usually be called more often than binded.
                */
                const compilation: CompilationResult = compile(
                    value, {scope, execute: true, binding: domNode}
                )

                if (compilation.error)
                    void log.warn(
                        'Error occurred during compiling given event',
                        `binding "${attributeName}" on node:`,
                        domNode,
                        compilation.error
                    )
                else
                    component.addSecureEventListener(
                        domNode,
                        name,
                        (...parameters: Array<unknown>): void => {
                            scope.event = parameters[0]
                            scope.parameters = parameters

                            try {
                                compilation.templateFunction(
                                    /*
                                        NOTE: We want to be sure to have
                                        the same ordering as we have for
                                        the scope names and to call
                                        internal registered getter by
                                        retrieving values. So simple using
                                        "...Object.values(scope)" is not
                                        appreciate here.
                                    */
                                    ...compilation.originalScopeNames.map(
                                        (name: string): unknown =>
                                            scope[name]
                                    )
                                )
                            } catch (error) {
                                void log.warn(
                                    'Error occurred during processing',
                                    'given event binding',
                                    `"${attributeName}" on node:`,
                                    domNode,
                                    `Given expression "${value}" could`,
                                    'not be evaluated with given scope',
                                    'names "' +
                                    compilation.scopeNames.join('", "') +
                                    `": ${represent(error)}`
                                )
                            }
                        }
                    )
            }
        }
    }
}
/**
 * Binds properties and event handler to given, sibling, and nested nodes.
 * @param component - Component to bind to.
 * @param domNode - Node to start traversing from.
 * @param scope - Scope to render property value again.
 * @param renderSlots - Indicates whether to render nested elements of
 * slots (determined by an existing corresponding attribute).
 * @param eventBindings - Indicates whether to bind event handler.
 * @param valueBindings - Indicates whether to bind attribute and property
 * values.
 */
export const applyBindings = (
    component: BindingComponent,
    domNode: Node | null,
    scope: Mapping<unknown>,
    renderSlots = true,
    eventBindings = true,
    valueBindings = true
) => {
    while (domNode) {
        if (
            (domNode as Partial<HTMLElement>).attributes?.length &&
            (renderSlots || !(domNode as HTMLElement).getAttribute('slot'))
        )
            component.applyBinding(
                domNode, scope, eventBindings, valueBindings
            )
        /*
            NOTE: Slots of nested custom components (recognized by their
            dash in name) should be rendered by their own.
        */
        if (!domNode.nodeName.toLowerCase().includes('-'))
            component.applyBindings(
                domNode.firstChild,
                scope,
                true,
                eventBindings,
                valueBindings
            )

        domNode = domNode.nextSibling
    }
}
/**
 * Adds an event listener to the given dom node so that it will be
 * deregistered when the component instance is destroyed.
 * @param component - Component to bind to.
 * @param domNode - Node to assign event handler to.
 * @param name - Event name.
 * @param handler - Callback to trigger when given event occurs.
 * @param options - Add event listener options.
 * @param removeOptions - Remove event listener options.
 * @returns Deregister function.
 */
export const addSecureEventListener = <EventName extends KnownEventName>(
    component: BindingComponent,
    domNode: Node | Window,
    name: EventName,
    handler: (this: Window, event: KnownWindowEventMap[EventName]) => void,
    options?: boolean | AddEventListenerOptions,
    removeOptions?: EventListenerOptions
): () => void => {
    /*
        NOTE: Has to be done before retrieving the event map since it may
        be removed when the old handler was the last one registered.
    */
    component.domNodeEventBindings.get(domNode)?.get(name)?.()

    if (!component.domNodeEventBindings.has(domNode))
        component.domNodeEventBindings.set(
            // eslint-disable-next-line func-call-spacing
            domNode, new Map<string, () => void>()
        )

    const eventMap =
        component.domNodeEventBindings.get(domNode) as EventCallbackMapping

    /**
     * Removes the registered event listener and its tracked binding unless
     * it has already been replaced by a successor. Empty event maps are
     * removed as well.
     */
    const deregister = () => {
        domNode.removeEventListener(
            name,
            handler as EventListenerOrEventListenerObject,
            removeOptions
        )

        // NOTE: An outdated deregister should not remove its successor.
        if (eventMap.get(name) === deregister)
            eventMap.delete(name)

        if (
            eventMap.size === 0 &&
            component.domNodeEventBindings.get(domNode) === eventMap
        )
            component.domNodeEventBindings.delete(domNode)
    }
    eventMap.set(name, deregister)

    domNode.addEventListener(
        name, handler as EventListenerOrEventListenerObject, options
    )

    return deregister
}
