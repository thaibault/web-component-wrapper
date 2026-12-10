// -*- coding: utf-8 -*-
/** @module WebParts/reflection */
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
import type {Mapping} from 'clientnode'

import type {EventMapper, EventMapping} from '../type'
import type Web from '../Web'

import {
    camelCaseToDelimited, extend, isFunction, isObject, represent
} from 'clientnode'
import {
    any,
    array,
    arrayOf,
    boolean,
    element,
    elementType,
    exact,
    func,
    instanceOf,
    node,
    number,
    object,
    objectOf,
    shape,
    string,
    symbol
} from 'clientnode/property-types'
// endregion
/**
 * Component properties and methods needed to reflect properties.
 */
export type ReflectionComponent<
    ExternalProperties extends Mapping<unknown> = Mapping<unknown>,
    InternalProperties extends Mapping<unknown> = Mapping<unknown>
> = Pick<
    Web<HTMLElement, ExternalProperties, InternalProperties>,
    'batchUpdates' |
    'externalProperties' |
    'getAttribute' |
    'getPropertyAlias' |
    'getPropertyValue' |
    'hasAttribute' |
    'ignoreAttributeUpdateObservations' |
    'instance' |
    'internalProperties' |
    'isConnected' |
    'reflectExternalProperties' |
    'reflectProperties' |
    'removeAttribute' |
    'self' |
    'setAttribute' |
    'setExternalPropertyValue' |
    'setInternalPropertyValue' |
    'triggerRender'
>
/**
 * Determines if a given property name exists in wrapped component state.
 * @param component - Component to reflect properties on.
 * @param name - Property name to check if exists in state.
 * @returns Boolean result.
 */
export const isStateProperty = (
    component: ReflectionComponent,
    name: string
): boolean => {
    return Boolean(
        component.instance?.current?.state &&
        (
            Object.prototype.hasOwnProperty.call(
                component.instance.current.state, name
            ) ||
            component.instance.current.state.modelState &&
            Object.prototype.hasOwnProperty.call(
                component.instance.current.state.modelState, name
            )
        )
    )
}
/**
 * Generates an alias to name and the other way around mapping if not
 * exists.
 * @param component - Component to reflect properties on.
 */
export const generateAliasIndex = (component: ReflectionComponent) => {
    // NOTE: Static properties of a parent class are inherited.
    if (
        !Object.prototype.hasOwnProperty.call(
            component.self, '_propertyAliasIndex'
        ) ||
        !component.self._propertyAliasIndex
    ) {
        component.self._propertyAliasIndex = {...component.self.propertyAliases}
        // Align alias mapping for better performance while mapping them.
        for (const [name, value] of Object.entries(
            component.self._propertyAliasIndex
        ))
            if (!Object.prototype.hasOwnProperty.call(
                component.self._propertyAliasIndex, value
            ))
                component.self._propertyAliasIndex[value] = name
    }
}
/**
 * Reflects wrapped component state back to web-component's attributes.
 * @param component - Component to reflect properties on.
 * @param properties - Properties to update in reflected attribute state.
 */
export const reflectExternalProperties = (
    component: ReflectionComponent,
    properties: Partial<Mapping<unknown>>
): void => {
    /*
        NOTE: We can avoid an additional attribute parsing for
        reflections.
    */
    component.ignoreAttributeUpdateObservations = true
    for (const [name, value] of Object.entries(properties)) {
        component.setExternalPropertyValue(name, value)

        if (!component.isConnected)
            continue

        const attributeName: string = camelCaseToDelimited(name)
        if (component.self._propertiesToReflectAsAttributes?.has(name))
            switch (
                component.self._propertiesToReflectAsAttributes.get(name)
            ) {
            case boolean:
            case 'boolean':
                if (value) {
                    if (component.getAttribute(attributeName) !== '')
                        component.setAttribute(attributeName, '')
                } else if (component.hasAttribute(attributeName))
                    component.removeAttribute(attributeName)
                break
            case func:
            case 'function':
                break
            case 'json':
                if (value) {
                    const representation: string = JSON.stringify(value)
                    if (
                        representation &&
                        component.getAttribute(attributeName) !== representation
                    ) {
                        component.setAttribute(attributeName, representation)

                        break
                    }
                }
                if (component.hasAttribute(attributeName))
                    component.removeAttribute(attributeName)

                break
            case number:
            case 'number':
                if (typeof value === 'number' && !isNaN(value)) {
                    const valueAsString = String(value)
                    if (component.getAttribute(attributeName) !== valueAsString)
                        component.setAttribute(attributeName, valueAsString)
                } else if (component.hasAttribute(attributeName))
                    component.removeAttribute(attributeName)

                break
            case string:
            case 'string':
                if (value) {
                    if (component.getAttribute(attributeName) !== value)
                        component.setAttribute(attributeName, value as string)
                } else if (component.hasAttribute(attributeName))
                    component.removeAttribute(attributeName)

                break
            case any:
            case array:
            case arrayOf:
            case element:
            case elementType:
            case instanceOf:
            case node:
            case object:
            case 'object':
            case objectOf:
            case shape:
            case exact:
            case symbol:
            default:
                if (value) {
                    const representation: string = represent(value)
                    if (
                        representation &&
                        component.getAttribute(attributeName) !== representation
                    ) {
                        component.setAttribute(attributeName, representation)

                        break
                    }
                }
                if (component.hasAttribute(attributeName))
                    component.removeAttribute(attributeName)

                break
            }
    }

    component.ignoreAttributeUpdateObservations = false
}
/**
 * Reflects wrapped component state back to web-component's attributes and
 * properties.
 * @param component - Component to reflect properties on.
 * @param properties - Properties to update in reflected property state.
 */
export const reflectProperties = (
    component: ReflectionComponent,
    properties: Partial<Mapping<unknown>>
): void => {
    component.reflectExternalProperties(properties)

    /*
        NOTE: Do not reflect properties which are hold in state. These
        values are only set once when they are explicitly set
        (see "setPropertyValue").
    */
    if (
        component.instance?.current?.state &&
        typeof component.instance.current.state === 'object'
    )
        for (const name of Object.keys(component.instance.current.state)
            .concat(
                component.instance.current.state.modelState ?
                    Object.keys(component.instance.current.state.modelState) :
                    []
            )
        )
            if (Object.prototype.hasOwnProperty.call(
                component.internalProperties, name
            ))
                /*
                    We want to avoid fully deleting this property to know
                    which properties exist in the underlying instance.
                */
                component.setInternalPropertyValue(name, undefined)

    if (
        (component.internalProperties.model as {state?: unknown} | null)?.state
    ) {
        delete (component.internalProperties.model as {state: unknown}).state

        component.setInternalPropertyValue(
            'model', component.internalProperties.model
        )
    }

    for (const name of component.self.controllableProperties)
        if (Object.prototype.hasOwnProperty.call(properties, name))
            component.setInternalPropertyValue(name, properties[name])
}
/*
    Number of currently running event reflections per component and the
    batch updates configuration to restore when the last one has finished.
*/
const runningEventReflections = new WeakMap<
    object, {batchUpdates: boolean, count: number}
>()
/**
 * Reflect the given event handler call with the given parameter back to
 * current properties state.
 * @param component - Component to reflect properties on.
 * @param name - Event name.
 * @param parameters - List of parameter to given event handler call.
 * @returns Mapped properties or null if nothing could be mapped.
 */
export const reflectEventToProperties = async <
    ExternalProperties extends Mapping<unknown> = Mapping<unknown>,
    InternalProperties extends Mapping<unknown> = Mapping<unknown>
>(
    component: ReflectionComponent<ExternalProperties, InternalProperties>,
    name: string,
    parameters: Array<unknown>
): Promise<Partial<ExternalProperties> | null> => {
    /*
        NOTE: We enforce to update component state immediately after an
        event occurs since batching usually does not make sense here. An
        event runs within its own context.
        On the other hand, it can be necessary to immediately reflect a
        property change to the component internal state to avoid
        contradicting internal render cycles.
        NOTE: Event mapper may be asynchronous, so reflections can overlap.
        The original configuration is restored when the last one has
        finished (even if it failed).
    */
    let state = runningEventReflections.get(component)
    if (!state) {
        state = {batchUpdates: component.batchUpdates, count: 0}
        runningEventReflections.set(component, state)
    }
    state.count += 1
    component.batchUpdates = false

    try {
        return await reflectEventToPropertiesUnbatched(
            component, name, parameters
        )
    } finally {
        state.count -= 1
        if (state.count === 0) {
            runningEventReflections.delete(component)
            component.batchUpdates = state.batchUpdates
        }
    }
}
/**
 * Reflect the given event handler call with the given parameter back to
 * current properties state (batching has to be disabled by the caller).
 * @param component - Component to reflect properties on.
 * @param name - Event name.
 * @param parameters - List of parameter to given event handler call.
 * @returns Mapped properties or null if nothing could be mapped.
 */
const reflectEventToPropertiesUnbatched = async <
    ExternalProperties extends Mapping<unknown> = Mapping<unknown>,
    InternalProperties extends Mapping<unknown> = Mapping<unknown>
>(
    component: ReflectionComponent<ExternalProperties, InternalProperties>,
    name: string,
    parameters: Array<unknown>
): Promise<Partial<ExternalProperties> | null> => {
    let result: Partial<ExternalProperties> | null = null

    let handled = false
    // region check if there exists an explicit mapper
    if (
        component.self.eventToPropertyMapping &&
        Object.prototype.hasOwnProperty.call(
            component.self.eventToPropertyMapping, name
        ) &&
        isFunction(component.self.eventToPropertyMapping[name])
    ) {
        const wrappedMapping: (
            EventMapping<ExternalProperties, InternalProperties> |
            Promise<EventMapping<ExternalProperties, InternalProperties>>
        ) = (
            component.self.eventToPropertyMapping[name] as
                EventMapper<ExternalProperties, InternalProperties>
        )(...parameters, component)

        const mapping: EventMapping<
            ExternalProperties, InternalProperties
        > = (
            wrappedMapping &&
            'then' in wrappedMapping &&
            isFunction((wrappedMapping as {then: unknown}).then)
        ) ?
            await wrappedMapping :
            wrappedMapping as
                EventMapping<ExternalProperties, InternalProperties>

        handled = true
        if (Array.isArray(mapping)) {
            result = mapping[0]
            component.reflectProperties(result)
            extend(true, component.internalProperties, mapping[1])
        } else if (mapping === null)
            handled = false
        else if (typeof mapping === 'object') {
            result = mapping
            component.reflectProperties(mapping)
        }
    }
    // endregion
    if (!handled && parameters.length > 0 && isObject(parameters[0])) {
        /*
            Identified as somehow throw data back event (no synthetic
            event; derived from a user-triggered one) when following
            condition does not hold.
        */
        let newProperties: ExternalProperties =
            parameters[0] as ExternalProperties
        if (
            'persist' in parameters[0] &&
            isFunction((parameters[0] as {persist: () => void}).persist)
        ) {
            newProperties = {} as ExternalProperties
            for (const propertyName of Object.keys(
                component.self.propertyTypes
            ))
                for (const name of [propertyName].concat(
                    component.getPropertyAlias(propertyName) ?? []
                )) {
                    const currentValue: unknown =
                        (
                            (parameters[0] as unknown as Event)
                                .currentTarget &&
                            Object.prototype.hasOwnProperty.call(
                                (parameters[0] as
                                    unknown as
                                    {currentTarget: Mapping<unknown>}
                                ).currentTarget,
                                name
                            )
                        ) ?
                            /*
                                Update all known properties from event
                                target instance.
                            */
                            (parameters[0] as
                                unknown as
                                {currentTarget: Mapping<unknown>}
                            ).currentTarget[name] :
                            /*
                                Update all known properties from adapter
                                instance.
                            */
                            component.getPropertyValue(name)

                    if (currentValue !== component.externalProperties[name])
                        (newProperties as Mapping<unknown>)[name] =
                            currentValue
                }
        } else if (![null, undefined].includes(
            (newProperties.detail as {value: null} | null)?.value
        ))
            newProperties = {...newProperties.detail as ExternalProperties}

        result = newProperties
        component.reflectProperties(newProperties)
    }

    component.triggerRender('propertyReflected')

    return result
}
